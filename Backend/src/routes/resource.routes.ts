import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { Router, Response } from 'express';
import { ResultSetHeader, RowDataPacket } from 'mysql2';
import pool from '../config/db.js';
import {
  AuthenticatedRequest,
  optionalAuth,
  requireAuth,
  requireRole,
} from '../middleware/auth.middleware.js';
import {
  ALLOWED_MIME_TYPES,
  ALLOWED_RESOURCE_EXTENSIONS,
  getFileExtension,
  MAX_RESOURCE_FILE_BYTES,
  RESOURCE_UPLOAD_DIR,
  uploadResourceFile,
} from '../middleware/upload.middleware.js';
import {
  createSignedReadUrl,
  createSignedUploadUrl,
  deleteStorageObject,
  getObjectMetadata,
} from '../services/supabaseStorage.js';

const router = Router();

const VALID_VISIBILITIES = new Set(['Public', 'Department Only', 'Private']);

const EXTENSION_MIME_MAP: Record<string, Set<string>> = {
  pdf: new Set(['application/pdf', 'application/octet-stream']),
  doc: new Set(['application/msword', 'application/octet-stream']),
  docx: new Set([
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/octet-stream',
  ]),
  ppt: new Set(['application/vnd.ms-powerpoint', 'application/octet-stream']),
  pptx: new Set([
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/octet-stream',
  ]),
};

interface ResourceRow extends RowDataPacket {
  id: number;
  title: string;
  description: string;
  department: string;
  semester: number;
  subject: string;
  category_id: number;
  category_name: string;
  file_type: string;
  file_name: string;
  file_path: string;
  file_size: number;
  keywords: unknown;
  visibility: 'Public' | 'Department Only' | 'Private';
  status: 'Published' | 'Removed';
  downloads: number;
  uploaded_by: number;
  uploader_name: string;
  uploader_usn: string | null;
  uploader_department: string | null;
  created_at: Date;
  updated_at: Date;
}

interface CategoryRow extends RowDataPacket {
  id: number;
  name: string;
}

interface DeptRow extends RowDataPacket {
  department: string;
}

function parsePositiveInt(value: string | string[] | undefined): number | null {
  const raw = Array.isArray(value) ? value[0] : value;
  const num = Number(raw);
  if (!Number.isInteger(num) || num <= 0) return null;
  return num;
}

function parseKeywords(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((k) => String(k ?? '').trim()).filter(Boolean);
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return parsed.map((k) => String(k ?? '').trim()).filter(Boolean);
        }
      } catch {
        // Fallback to comma-separated parsing
      }
    }
    return trimmed
      .split(',')
      .map((k) => k.trim())
      .filter(Boolean);
  }
  return [];
}

async function removeFileSafely(filePath: string | undefined): Promise<void> {
  if (!filePath) return;
  try {
    const resolved = path.isAbsolute(filePath)
      ? path.resolve(filePath)
      : path.resolve(process.cwd(), filePath);
    if (!resolved.startsWith(RESOURCE_UPLOAD_DIR + path.sep)) {
      return;
    }
    await fs.unlink(resolved);
  } catch {
    // Ignore missing files on cleanup
  }
}

async function getStudentDepartment(userId: number): Promise<string | null> {
  const [rows] = await pool.query<DeptRow[]>(
    'SELECT department FROM student_profiles WHERE user_id = ? LIMIT 1',
    [userId]
  );
  return rows[0]?.department ?? null;
}

function formatResourceResponse(row: ResourceRow) {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    department: row.department,
    semester: String(row.semester),
    subject: row.subject,
    categoryId: row.category_id,
    category: row.category_name,
    fileType: row.file_type,
    fileName: row.file_name,
    fileSize: row.file_size,
    keywords: parseKeywords(row.keywords),
    visibility: row.visibility,
    status: row.status,
    downloads: row.downloads,
    uploadedById: row.uploaded_by,
    uploadedByName: row.uploader_name,
    uploader: {
      id: row.uploaded_by,
      fullName: row.uploader_name,
      usn: row.uploader_usn || undefined,
      department: row.uploader_department || undefined,
    },
    uploadDate: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function checkResourceAccess(
  row: ResourceRow,
  reqUser: AuthenticatedRequest['user']
): Promise<{ allowed: boolean; statusCode?: number; message?: string }> {
  if (row.status !== 'Published' && reqUser?.role !== 'admin') {
    return { allowed: false, statusCode: 404, message: 'Resource not found.' };
  }

  if (row.visibility === 'Public') {
    return { allowed: true };
  }

  if (!reqUser) {
    return {
      allowed: false,
      statusCode: 401,
      message: 'Authentication required to access this resource.',
    };
  }

  if (reqUser.role === 'admin' || row.uploaded_by === reqUser.id) {
    return { allowed: true };
  }

  if (row.visibility === 'Department Only') {
    const dept = await getStudentDepartment(reqUser.id);
    if (dept && dept === row.department) {
      return { allowed: true };
    }
    return {
      allowed: false,
      statusCode: 403,
      message: 'Forbidden: this resource is restricted to its department.',
    };
  }

  return {
    allowed: false,
    statusCode: 403,
    message: 'Forbidden: this resource is private.',
  };
}

const RESOURCE_BASE_SELECT = `
  SELECT r.*,
         c.name AS category_name,
         u.full_name AS uploader_name,
         sp.usn AS uploader_usn,
         sp.department AS uploader_department
  FROM resources r
  JOIN categories c ON c.id = r.category_id
  JOIN users u ON u.id = r.uploaded_by
  LEFT JOIN student_profiles sp ON sp.user_id = u.id
`;

const RESOURCE_OBJECT_PATH_REGEX =
  /^resources\/\d+\/res_[a-zA-Z0-9_]+\.(pdf|doc|docx|ppt|pptx)$/;

function isSupabaseObjectPath(filePath: string | undefined): boolean {
  return Boolean(filePath && filePath.startsWith('resources/'));
}

function normalizeMimeType(raw: string | null | undefined): string {
  return String(raw || '')
    .split(';')[0]
    .trim()
    .toLowerCase();
}

async function validateResourceMetadata(
  body: Record<string, unknown>
): Promise<
  | {
      ok: true;
      data: {
        title: string;
        description: string;
        department: string;
        semester: number;
        subject: string;
        categoryRow: CategoryRow;
        visibility: string;
        keywords: string[];
      };
    }
  | { ok: false; status: number; message: string }
> {
  const title = String(body.title ?? '').trim();
  const description = String(body.description ?? '').trim();
  const department = String(body.department ?? '').trim().toUpperCase();
  const semester = Number(body.semester);
  const subject = String(body.subject ?? '').trim();
  const categoryInput = String(body.category ?? '').trim();
  const categoryIdInput = body.categoryId ? Number(body.categoryId) : null;
  const visibility = String(body.visibility ?? 'Public').trim();
  const keywords = parseKeywords(body.keywords);

  if (title.length < 4 || title.length > 200) {
    return {
      ok: false,
      status: 400,
      message: 'Title must be between 4 and 200 characters.',
    };
  }
  if (description.length < 10) {
    return {
      ok: false,
      status: 400,
      message: 'Description must be at least 10 characters.',
    };
  }
  if (!department || !subject || !Number.isInteger(semester) || semester < 1 || semester > 8) {
    return {
      ok: false,
      status: 400,
      message: 'Department, subject, and semester (1-8) are required.',
    };
  }
  if (!VALID_VISIBILITIES.has(visibility)) {
    return {
      ok: false,
      status: 400,
      message: "Visibility must be 'Public', 'Department Only', or 'Private'.",
    };
  }
  if (!categoryIdInput && !categoryInput) {
    return {
      ok: false,
      status: 400,
      message: 'Resource category is required.',
    };
  }

  let categoryRow: CategoryRow | undefined;
  if (categoryIdInput && Number.isInteger(categoryIdInput) && categoryIdInput > 0) {
    const [rows] = await pool.query<CategoryRow[]>(
      'SELECT id, name FROM categories WHERE id = ? AND is_active = TRUE LIMIT 1',
      [categoryIdInput]
    );
    categoryRow = rows[0];
  } else {
    const [rows] = await pool.query<CategoryRow[]>(
      'SELECT id, name FROM categories WHERE LOWER(name) = LOWER(?) AND is_active = TRUE LIMIT 1',
      [categoryInput]
    );
    categoryRow = rows[0];
  }

  if (!categoryRow) {
    return {
      ok: false,
      status: 400,
      message: 'Selected category was not found or is inactive.',
    };
  }

  return {
    ok: true,
    data: {
      title,
      description,
      department,
      semester,
      subject,
      categoryRow,
      visibility,
      keywords,
    },
  };
}

/* ============================================================================
   0. REQUEST SIGNED UPLOAD URL (POST /api/v1/resources/upload-url)
   ============================================================================ */
router.post(
  '/upload-url',
  requireAuth,
  requireRole('student'),
  async (req: AuthenticatedRequest, res: Response) => {
    if (!req.user) {
      res.status(401).json({ ok: false, message: 'Authentication required.' });
      return;
    }

    const rawFileName = String(req.body?.fileName ?? '').trim();
    const safeBaseName = path.basename(rawFileName);
    const fileSize = Number(req.body?.fileSize);
    const mimeType = String(req.body?.mimeType ?? '').trim().toLowerCase();

    if (
      !safeBaseName ||
      rawFileName.includes('..') ||
      rawFileName.includes('/') ||
      rawFileName.includes('\\')
    ) {
      res.status(400).json({ ok: false, message: 'Valid original fileName is required.' });
      return;
    }

    const ext = getFileExtension(safeBaseName);
    if (!ALLOWED_RESOURCE_EXTENSIONS.has(ext)) {
      res.status(400).json({
        ok: false,
        message: `Unsupported file format (.${ext || 'unknown'}). Allowed: PDF, DOC, DOCX, PPT, PPTX.`,
      });
      return;
    }

    const allowedForExt = EXTENSION_MIME_MAP[ext];
    if (!mimeType || !ALLOWED_MIME_TYPES.has(mimeType) || !allowedForExt?.has(mimeType)) {
      res.status(400).json({
        ok: false,
        message: 'Unsupported file MIME type for the selected file extension.',
      });
      return;
    }

    if (!Number.isFinite(fileSize) || fileSize <= 0) {
      res.status(400).json({
        ok: false,
        message: 'fileSize must be greater than 0 bytes.',
      });
      return;
    }
    if (fileSize > MAX_RESOURCE_FILE_BYTES) {
      res.status(413).json({
        ok: false,
        message: 'File exceeds the maximum 10 MB upload limit.',
      });
      return;
    }

    try {
      const metaCheck = await validateResourceMetadata((req.body || {}) as Record<string, unknown>);
      if (!metaCheck.ok) {
        res.status(metaCheck.status).json({ ok: false, message: metaCheck.message });
        return;
      }

      const uniqueId = `${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;
      const objectPath = `resources/${req.user.id}/res_${uniqueId}.${ext}`;
      const signed = await createSignedUploadUrl(objectPath);

      res.status(200).json({
        ok: true,
        upload: {
          signedUrl: signed.signedUrl,
          token: signed.token,
          objectPath: signed.path,
          fileType: ext.toUpperCase(),
          maxFileBytes: MAX_RESOURCE_FILE_BYTES,
        },
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to authorize upload.';
      res.status(500).json({ ok: false, message });
    }
  }
);

/* ============================================================================
   0B. CONFIRM SUPABASE UPLOAD (POST /api/v1/resources/confirm)
   ============================================================================ */
router.post(
  '/confirm',
  requireAuth,
  requireRole('student'),
  async (req: AuthenticatedRequest, res: Response) => {
    if (!req.user) {
      res.status(401).json({ ok: false, message: 'Authentication required.' });
      return;
    }

    const objectPath = String(req.body?.objectPath ?? '').trim().replace(/^\/+/, '');
    const rawFileName = String(req.body?.fileName ?? '').trim();
    const safeBaseName = path.basename(rawFileName);
    const expectedPrefix = `resources/${req.user.id}/`;

    if (
      !objectPath ||
      objectPath.includes('..') ||
      objectPath.includes('\\') ||
      !objectPath.startsWith(expectedPrefix) ||
      !RESOURCE_OBJECT_PATH_REGEX.test(objectPath)
    ) {
      res.status(400).json({
        ok: false,
        message: 'Invalid or unauthorized storage object path.',
      });
      return;
    }

    if (
      !safeBaseName ||
      rawFileName.includes('..') ||
      rawFileName.includes('/') ||
      rawFileName.includes('\\')
    ) {
      res.status(400).json({ ok: false, message: 'Valid original fileName is required.' });
      return;
    }

    const ext = getFileExtension(safeBaseName);
    const objectExt = getFileExtension(objectPath);
    if (!ALLOWED_RESOURCE_EXTENSIONS.has(ext) || ext !== objectExt) {
      res.status(400).json({
        ok: false,
        message: 'File extension does not match allowed resource formats.',
      });
      return;
    }

    try {
      // Prevent duplicate confirmation for the same objectPath
      const [existingRows] = await pool.query<RowDataPacket[]>(
        'SELECT id FROM resources WHERE file_path = ? LIMIT 1',
        [objectPath]
      );
      if (existingRows.length > 0) {
        res.status(409).json({
          ok: false,
          message: 'This uploaded resource has already been confirmed.',
        });
        return;
      }

      // Verify the object actually exists in the private Supabase bucket
      const objectMeta = await getObjectMetadata(objectPath);
      if (!objectMeta.exists) {
        res.status(400).json({
          ok: false,
          message: 'Uploaded file was not found in storage. Please upload the file first.',
        });
        return;
      }

      if (objectMeta.size === null || objectMeta.size <= 0) {
        await deleteStorageObject(objectPath).catch(() => {});
        res.status(400).json({
          ok: false,
          message: 'Uploaded file is empty or invalid.',
        });
        return;
      }

      if (objectMeta.size > MAX_RESOURCE_FILE_BYTES) {
        await deleteStorageObject(objectPath).catch(() => {});
        res.status(413).json({
          ok: false,
          message: 'Uploaded file exceeds the maximum 10 MB upload limit.',
        });
        return;
      }

      const storedMime = normalizeMimeType(objectMeta.contentType);
      const allowedForExt = EXTENSION_MIME_MAP[ext];
      if (storedMime && (!ALLOWED_MIME_TYPES.has(storedMime) || !allowedForExt?.has(storedMime))) {
        await deleteStorageObject(objectPath).catch(() => {});
        res.status(400).json({
          ok: false,
          message: 'Uploaded file content type is not allowed for this extension.',
        });
        return;
      }

      // Revalidate metadata and active category
      const metaCheck = await validateResourceMetadata((req.body || {}) as Record<string, unknown>);
      if (!metaCheck.ok) {
        res.status(metaCheck.status).json({ ok: false, message: metaCheck.message });
        return;
      }

      const { title, description, department, semester, subject, categoryRow, visibility, keywords } =
        metaCheck.data;

      let insertId: number;
      try {
        const [insertResult] = await pool.query<ResultSetHeader>(
          `INSERT INTO resources
           (title, description, department, semester, subject, category_id,
            file_type, file_name, file_path, file_size, keywords, visibility, status, uploaded_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Published', ?)`,
          [
            title,
            description,
            department,
            semester,
            subject,
            categoryRow.id,
            ext.toUpperCase(),
            safeBaseName,
            objectPath,
            objectMeta.size,
            JSON.stringify(keywords),
            visibility,
            req.user.id,
          ]
        );
        insertId = insertResult.insertId;
      } catch (dbErr) {
        // Avoid orphaned Supabase object if database insertion fails
        await deleteStorageObject(objectPath).catch(() => {});
        throw dbErr;
      }

      await pool.query(
        `INSERT INTO activities (user_id, text, icon)
         VALUES (?, ?, 'fa-cloud-arrow-up')`,
        [req.user.id, `Uploaded "${title}" (${categoryRow.name})`]
      );

      const [rows] = await pool.query<ResourceRow[]>(
        `${RESOURCE_BASE_SELECT} WHERE r.id = ? LIMIT 1`,
        [insertId]
      );

      res.status(201).json({
        ok: true,
        message: 'Academic resource uploaded and published.',
        resource: formatResourceResponse(rows[0]),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to confirm resource upload.';
      res.status(500).json({ ok: false, message });
    }
  }
);

/* ============================================================================
   1. UPLOAD RESOURCE (POST /api/v1/resources)
   ============================================================================ */
router.post(
  '/',
  requireAuth,
  requireRole('student'),
  uploadResourceFile.single('file'),
  async (req: AuthenticatedRequest, res: Response) => {
    const uploadedFile = req.file;
    if (!req.user) {
      await removeFileSafely(uploadedFile?.path);
      res.status(401).json({ ok: false, message: 'Authentication required.' });
      return;
    }

    if (!uploadedFile) {
      res.status(400).json({
        ok: false,
        message: 'Please attach a PDF, DOC, DOCX, PPT, or PPTX file.',
      });
      return;
    }

    const title = String(req.body.title ?? '').trim();
    const description = String(req.body.description ?? '').trim();
    const department = String(req.body.department ?? '').trim().toUpperCase();
    const semester = Number(req.body.semester);
    const subject = String(req.body.subject ?? '').trim();
    const categoryInput = String(req.body.category ?? '').trim();
    const categoryIdInput = req.body.categoryId ? Number(req.body.categoryId) : null;
    const visibility = String(req.body.visibility ?? 'Public').trim();
    const keywords = parseKeywords(req.body.keywords);

    if (title.length < 4 || title.length > 200) {
      await removeFileSafely(uploadedFile.path);
      res.status(400).json({
        ok: false,
        message: 'Title must be between 4 and 200 characters.',
      });
      return;
    }
    if (description.length < 10) {
      await removeFileSafely(uploadedFile.path);
      res.status(400).json({
        ok: false,
        message: 'Description must be at least 10 characters.',
      });
      return;
    }
    if (!department || !subject || !Number.isInteger(semester) || semester < 1 || semester > 8) {
      await removeFileSafely(uploadedFile.path);
      res.status(400).json({
        ok: false,
        message: 'Department, subject, and semester (1-8) are required.',
      });
      return;
    }
    if (!VALID_VISIBILITIES.has(visibility)) {
      await removeFileSafely(uploadedFile.path);
      res.status(400).json({
        ok: false,
        message: "Visibility must be 'Public', 'Department Only', or 'Private'.",
      });
      return;
    }
    if (!categoryIdInput && !categoryInput) {
      await removeFileSafely(uploadedFile.path);
      res.status(400).json({ ok: false, message: 'Resource category is required.' });
      return;
    }

    try {
      let categoryRow: CategoryRow | undefined;
      if (categoryIdInput && Number.isInteger(categoryIdInput) && categoryIdInput > 0) {
        const [rows] = await pool.query<CategoryRow[]>(
          'SELECT id, name FROM categories WHERE id = ? AND is_active = TRUE LIMIT 1',
          [categoryIdInput]
        );
        categoryRow = rows[0];
      } else {
        const [rows] = await pool.query<CategoryRow[]>(
          'SELECT id, name FROM categories WHERE LOWER(name) = LOWER(?) AND is_active = TRUE LIMIT 1',
          [categoryInput]
        );
        categoryRow = rows[0];
      }

      if (!categoryRow) {
        await removeFileSafely(uploadedFile.path);
        res.status(400).json({ ok: false, message: 'Selected category was not found or is inactive.' });
        return;
      }

      const fileType = getFileExtension(uploadedFile.originalname).toUpperCase();
      const relativeFilePath = path.posix.join('uploads', 'resources', uploadedFile.filename);

      const [insertResult] = await pool.query<ResultSetHeader>(
        `INSERT INTO resources
         (title, description, department, semester, subject, category_id,
          file_type, file_name, file_path, file_size, keywords, visibility, status, uploaded_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Published', ?)`,
        [
          title,
          description,
          department,
          semester,
          subject,
          categoryRow.id,
          fileType,
          uploadedFile.originalname,
          relativeFilePath,
          uploadedFile.size,
          JSON.stringify(keywords),
          visibility,
          req.user.id,
        ]
      );

      await pool.query(
        `INSERT INTO activities (user_id, text, icon)
         VALUES (?, ?, 'fa-cloud-arrow-up')`,
        [req.user.id, `Uploaded "${title}" (${categoryRow.name})`]
      );

      const [rows] = await pool.query<ResourceRow[]>(
        `${RESOURCE_BASE_SELECT} WHERE r.id = ? LIMIT 1`,
        [insertResult.insertId]
      );

      res.status(201).json({
        ok: true,
        message: 'Academic resource uploaded and published.',
        resource: formatResourceResponse(rows[0]),
      });
    } catch {
      await removeFileSafely(uploadedFile.path);
      res.status(500).json({ ok: false, message: 'Failed to save uploaded resource.' });
    }
  }
);

/* ============================================================================
   2. RESOURCE DISCOVERY & SEARCH (GET /api/v1/resources)
   ============================================================================ */
router.get('/', optionalAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const q = String(req.query.q ?? '').trim();
    const department = String(req.query.department ?? req.query.dept ?? '').trim().toUpperCase();
    const semesterRaw = req.query.semester ?? req.query.sem;
    const subject = String(req.query.subject ?? '').trim();
    const category = String(req.query.category ?? '').trim();
    const categoryId = req.query.categoryId ? Number(req.query.categoryId) : null;
    const fileType = String(req.query.fileType ?? req.query.type ?? '').trim().toUpperCase();
    const visibility = String(req.query.visibility ?? '').trim();
    const days = Number(req.query.days ?? 0);
    const sort = String(req.query.sort ?? 'newest').trim().toLowerCase();

    const conditions: string[] = ["r.status = 'Published'"];
    const params: Array<string | number> = [];

    // Enforce visibility access control in SQL
    if (!req.user) {
      conditions.push("r.visibility = 'Public'");
    } else if (req.user.role !== 'admin') {
      const userDept = await getStudentDepartment(req.user.id);
      if (userDept) {
        conditions.push(
          "(r.visibility = 'Public' OR r.uploaded_by = ? OR (r.visibility = 'Department Only' AND r.department = ?))"
        );
        params.push(req.user.id, userDept);
      } else {
        conditions.push("(r.visibility = 'Public' OR r.uploaded_by = ?)");
        params.push(req.user.id);
      }
    }

    if (q) {
      const like = `%${q}%`;
      conditions.push(
        '(r.title LIKE ? OR r.description LIKE ? OR r.subject LIKE ? OR CAST(r.keywords AS CHAR) LIKE ?)'
      );
      params.push(like, like, like, like);
    }

    if (department) {
      conditions.push('r.department = ?');
      params.push(department);
    }

    if (semesterRaw !== undefined && String(semesterRaw).trim() !== '') {
      const sem = Number(semesterRaw);
      if (Number.isInteger(sem) && sem >= 1 && sem <= 8) {
        conditions.push('r.semester = ?');
        params.push(sem);
      }
    }

    if (subject) {
      conditions.push('LOWER(r.subject) = LOWER(?)');
      params.push(subject);
    }

    if (categoryId && Number.isInteger(categoryId) && categoryId > 0) {
      conditions.push('r.category_id = ?');
      params.push(categoryId);
    } else if (category) {
      conditions.push('LOWER(c.name) = LOWER(?)');
      params.push(category);
    }

    if (fileType) {
      conditions.push('UPPER(r.file_type) = ?');
      params.push(fileType);
    }

    if (visibility && VALID_VISIBILITIES.has(visibility)) {
      conditions.push('r.visibility = ?');
      params.push(visibility);
    }

    if (Number.isInteger(days) && days > 0) {
      conditions.push('r.created_at >= DATE_SUB(NOW(), INTERVAL ? DAY)');
      params.push(days);
    }

    let orderBy = 'r.created_at DESC, r.id DESC';
    if (sort === 'oldest') {
      orderBy = 'r.created_at ASC, r.id ASC';
    } else if (sort === 'popular') {
      orderBy = 'r.downloads DESC, r.created_at DESC';
    }

    const sql = `${RESOURCE_BASE_SELECT} WHERE ${conditions.join(' AND ')} ORDER BY ${orderBy}`;
    const [rows] = await pool.query<ResourceRow[]>(sql, params);

    const resources = rows.map(formatResourceResponse);
    res.status(200).json({
      ok: true,
      count: resources.length,
      resources,
    });
  } catch {
    res.status(500).json({ ok: false, message: 'Failed to fetch resources.' });
  }
});

/* ============================================================================
   2B. MY UPLOADS (GET /api/v1/resources/mine)
   Must be defined before GET /:resourceId so 'mine' is not parsed as an ID.
   ============================================================================ */
router.get(
  '/mine',
  requireAuth,
  requireRole('student'),
  async (req: AuthenticatedRequest, res: Response) => {
    if (!req.user) {
      res.status(401).json({ ok: false, message: 'Authentication required.' });
      return;
    }

    try {
      const [rows] = await pool.query<ResourceRow[]>(
        `${RESOURCE_BASE_SELECT}
         WHERE r.uploaded_by = ?
         ORDER BY r.created_at DESC, r.id DESC`,
        [req.user.id]
      );

      const resources = rows.map(formatResourceResponse);
      res.status(200).json({
        ok: true,
        count: resources.length,
        resources,
      });
    } catch {
      res.status(500).json({ ok: false, message: 'Failed to load your uploaded resources.' });
    }
  }
);

/* ============================================================================
   3. RESOURCE DETAILS (GET /api/v1/resources/:resourceId)
   ============================================================================ */
router.get('/:resourceId', optionalAuth, async (req: AuthenticatedRequest, res: Response) => {
  const resourceId = parsePositiveInt(req.params.resourceId);
  if (!resourceId) {
    res.status(400).json({ ok: false, message: 'Invalid resource ID.' });
    return;
  }

  try {
    const [rows] = await pool.query<ResourceRow[]>(
      `${RESOURCE_BASE_SELECT} WHERE r.id = ? LIMIT 1`,
      [resourceId]
    );
    const row = rows[0];
    if (!row) {
      res.status(404).json({ ok: false, message: 'Resource not found.' });
      return;
    }

    const access = await checkResourceAccess(row, req.user);
    if (!access.allowed) {
      res.status(access.statusCode || 403).json({ ok: false, message: access.message });
      return;
    }

    res.status(200).json({
      ok: true,
      resource: formatResourceResponse(row),
    });
  } catch {
    res.status(500).json({ ok: false, message: 'Failed to load resource details.' });
  }
});

/* ============================================================================
   3B. UPDATE OWN RESOURCE METADATA (PUT /api/v1/resources/:resourceId)
   ============================================================================ */
router.put(
  '/:resourceId',
  requireAuth,
  requireRole('student'),
  async (req: AuthenticatedRequest, res: Response) => {
    if (!req.user) {
      res.status(401).json({ ok: false, message: 'Authentication required.' });
      return;
    }

    const resourceId = parsePositiveInt(req.params.resourceId);
    if (!resourceId) {
      res.status(400).json({ ok: false, message: 'Invalid resource ID.' });
      return;
    }

    try {
      const [existingRows] = await pool.query<ResourceRow[]>(
        `${RESOURCE_BASE_SELECT} WHERE r.id = ? LIMIT 1`,
        [resourceId]
      );
      const existing = existingRows[0];
      if (!existing) {
        res.status(404).json({ ok: false, message: 'Resource not found.' });
        return;
      }

      if (existing.uploaded_by !== req.user.id) {
        res.status(403).json({
          ok: false,
          message: 'Forbidden: you can only update resources you uploaded.',
        });
        return;
      }

      const title =
        req.body.title !== undefined ? String(req.body.title).trim() : existing.title;
      const description =
        req.body.description !== undefined
          ? String(req.body.description).trim()
          : existing.description;
      const department =
        req.body.department !== undefined
          ? String(req.body.department).trim().toUpperCase()
          : existing.department;
      const semester =
        req.body.semester !== undefined ? Number(req.body.semester) : existing.semester;
      const subject =
        req.body.subject !== undefined ? String(req.body.subject).trim() : existing.subject;
      const visibility =
        req.body.visibility !== undefined
          ? String(req.body.visibility).trim()
          : existing.visibility;
      const keywords =
        req.body.keywords !== undefined
          ? parseKeywords(req.body.keywords)
          : parseKeywords(existing.keywords);

      if (title.length < 4 || title.length > 200) {
        res.status(400).json({
          ok: false,
          message: 'Title must be between 4 and 200 characters.',
        });
        return;
      }
      if (description.length < 10) {
        res.status(400).json({
          ok: false,
          message: 'Description must be at least 10 characters.',
        });
        return;
      }
      if (!department || !subject || !Number.isInteger(semester) || semester < 1 || semester > 8) {
        res.status(400).json({
          ok: false,
          message: 'Department, subject, and semester (1-8) are required.',
        });
        return;
      }
      if (!VALID_VISIBILITIES.has(visibility)) {
        res.status(400).json({
          ok: false,
          message: "Visibility must be 'Public', 'Department Only', or 'Private'.",
        });
        return;
      }

      let categoryId = existing.category_id;
      const categoryIdInput = req.body.categoryId ? Number(req.body.categoryId) : null;
      const categoryNameInput =
        req.body.category !== undefined ? String(req.body.category).trim() : '';

      if (categoryIdInput && Number.isInteger(categoryIdInput) && categoryIdInput > 0) {
        const [catRows] = await pool.query<CategoryRow[]>(
          'SELECT id, name FROM categories WHERE id = ? AND is_active = TRUE LIMIT 1',
          [categoryIdInput]
        );
        if (!catRows[0]) {
          res.status(400).json({
            ok: false,
            message: 'Selected category was not found or is inactive.',
          });
          return;
        }
        categoryId = catRows[0].id;
      } else if (categoryNameInput) {
        const [catRows] = await pool.query<CategoryRow[]>(
          'SELECT id, name FROM categories WHERE LOWER(name) = LOWER(?) AND is_active = TRUE LIMIT 1',
          [categoryNameInput]
        );
        if (!catRows[0]) {
          res.status(400).json({
            ok: false,
            message: 'Selected category was not found or is inactive.',
          });
          return;
        }
        categoryId = catRows[0].id;
      }

      await pool.query(
        `UPDATE resources
         SET title = ?, description = ?, department = ?, semester = ?,
             subject = ?, category_id = ?, visibility = ?, keywords = ?
         WHERE id = ? AND uploaded_by = ?`,
        [
          title,
          description,
          department,
          semester,
          subject,
          categoryId,
          visibility,
          JSON.stringify(keywords),
          resourceId,
          req.user.id,
        ]
      );

      const [updatedRows] = await pool.query<ResourceRow[]>(
        `${RESOURCE_BASE_SELECT} WHERE r.id = ? LIMIT 1`,
        [resourceId]
      );

      res.status(200).json({
        ok: true,
        message: 'Resource updated successfully.',
        resource: formatResourceResponse(updatedRows[0]),
      });
    } catch {
      res.status(500).json({ ok: false, message: 'Failed to update resource.' });
    }
  }
);

/* ============================================================================
   3C. RESOURCE INLINE PREVIEW (GET /api/v1/resources/:resourceId/preview)
   ============================================================================ */
router.get(
  '/:resourceId/preview',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    const resourceId = parsePositiveInt(req.params.resourceId);
    if (!resourceId) {
      res.status(400).json({ ok: false, message: 'Invalid resource ID.' });
      return;
    }

    try {
      const [rows] = await pool.query<ResourceRow[]>(
        `${RESOURCE_BASE_SELECT} WHERE r.id = ? LIMIT 1`,
        [resourceId]
      );
      const row = rows[0];
      if (!row) {
        res.status(404).json({ ok: false, message: 'Resource not found.' });
        return;
      }

      const access = await checkResourceAccess(row, req.user);
      if (!access.allowed) {
        res.status(access.statusCode || 403).json({ ok: false, message: access.message });
        return;
      }

      if (row.file_type.toUpperCase() !== 'PDF') {
        res.status(415).json({
          ok: false,
          message: `Inline browser preview is only supported for PDF files (this file is ${row.file_type}). Please download to view.`,
        });
        return;
      }

      if (isSupabaseObjectPath(row.file_path)) {
        const signedUrl = await createSignedReadUrl(row.file_path, { expiresInSeconds: 60 });
        res.status(200).json({
          ok: true,
          mode: 'signed-url',
          url: signedUrl,
          fileName: row.file_name,
        });
        return;
      }

      const resolvedPath = path.resolve(process.cwd(), row.file_path);
      if (!resolvedPath.startsWith(RESOURCE_UPLOAD_DIR + path.sep)) {
        res.status(404).json({ ok: false, message: 'Stored resource file is unavailable.' });
        return;
      }

      try {
        await fs.access(resolvedPath);
      } catch {
        res.status(404).json({ ok: false, message: 'Stored resource file not found on server.' });
        return;
      }

      const safeName = row.file_name.replace(/["\r\n]/g, '');
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="${safeName}"`);
      res.sendFile(resolvedPath);
    } catch {
      res.status(500).json({ ok: false, message: 'Failed to preview resource.' });
    }
  }
);

/* ============================================================================
   4. RESOURCE DOWNLOAD (GET /api/v1/resources/:resourceId/download)
   ============================================================================ */
router.get(
  '/:resourceId/download',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    const resourceId = parsePositiveInt(req.params.resourceId);
    if (!resourceId) {
      res.status(400).json({ ok: false, message: 'Invalid resource ID.' });
      return;
    }

    try {
      const [rows] = await pool.query<ResourceRow[]>(
        `${RESOURCE_BASE_SELECT} WHERE r.id = ? LIMIT 1`,
        [resourceId]
      );
      const row = rows[0];
      if (!row) {
        res.status(404).json({ ok: false, message: 'Resource not found.' });
        return;
      }

      const access = await checkResourceAccess(row, req.user);
      if (!access.allowed) {
        res.status(access.statusCode || 403).json({ ok: false, message: access.message });
        return;
      }

      if (isSupabaseObjectPath(row.file_path)) {
        const signedUrl = await createSignedReadUrl(row.file_path, {
          expiresInSeconds: 60,
          downloadFileName: row.file_name,
        });
        await pool.query('UPDATE resources SET downloads = downloads + 1 WHERE id = ?', [
          resourceId,
        ]);
        res.status(200).json({
          ok: true,
          mode: 'signed-url',
          url: signedUrl,
          fileName: row.file_name,
        });
        return;
      }

      // Prevent path traversal: ensure file resolves strictly inside RESOURCE_UPLOAD_DIR
      const resolvedPath = path.resolve(process.cwd(), row.file_path);
      if (!resolvedPath.startsWith(RESOURCE_UPLOAD_DIR + path.sep)) {
        res.status(404).json({ ok: false, message: 'Stored resource file is unavailable.' });
        return;
      }

      try {
        await fs.access(resolvedPath);
      } catch {
        res.status(404).json({ ok: false, message: 'Stored resource file not found on server.' });
        return;
      }

      res.download(resolvedPath, row.file_name, (err) => {
        if (err) {
          if (!res.headersSent) {
            res.status(500).json({ ok: false, message: 'Failed to download file.' });
          }
          return;
        }
        // Increment download count only after successful transfer
        pool
          .query('UPDATE resources SET downloads = downloads + 1 WHERE id = ?', [resourceId])
          .catch(() => {});
      });
    } catch {
      res.status(500).json({ ok: false, message: 'Failed to download resource.' });
    }
  }
);

/* ============================================================================
   5. DELETE OWN RESOURCE (DELETE /api/v1/resources/:resourceId)
   ============================================================================ */
router.delete(
  '/:resourceId',
  requireAuth,
  requireRole('student'),
  async (req: AuthenticatedRequest, res: Response) => {
    if (!req.user) {
      res.status(401).json({ ok: false, message: 'Authentication required.' });
      return;
    }

    const resourceId = parsePositiveInt(req.params.resourceId);
    if (!resourceId) {
      res.status(400).json({ ok: false, message: 'Invalid resource ID.' });
      return;
    }

    try {
      const [rows] = await pool.query<ResourceRow[]>(
        `${RESOURCE_BASE_SELECT} WHERE r.id = ? LIMIT 1`,
        [resourceId]
      );
      const row = rows[0];
      if (!row) {
        res.status(404).json({ ok: false, message: 'Resource not found.' });
        return;
      }

      if (row.uploaded_by !== req.user.id) {
        res.status(403).json({
          ok: false,
          message: 'Forbidden: you can only delete resources you uploaded.',
        });
        return;
      }

      if (isSupabaseObjectPath(row.file_path)) {
        const conn = await pool.getConnection();
        try {
          await conn.beginTransaction();
          await conn.query('DELETE FROM resources WHERE id = ? AND uploaded_by = ?', [
            resourceId,
            req.user.id,
          ]);
          await conn.query(
            `INSERT INTO activities (user_id, text, icon)
             VALUES (?, ?, 'fa-trash')`,
            [req.user.id, `Deleted resource "${row.title}"`]
          );
          await conn.commit();
        } catch (err) {
          await conn.rollback().catch(() => {});
          throw err;
        } finally {
          conn.release();
        }

        try {
          await deleteStorageObject(row.file_path);
        } catch (storageErr) {
          const reason = storageErr instanceof Error ? storageErr.message : 'Unknown error';
          console.warn(
            `[Resource Delete] DB record ${resourceId} deleted, but Supabase cleanup failed for ${row.file_path}: ${reason}`
          );
        }

        res.status(200).json({ ok: true, message: 'Resource deleted successfully.' });
        return;
      }

      await pool.query('DELETE FROM resources WHERE id = ? AND uploaded_by = ?', [
        resourceId,
        req.user.id,
      ]);

      await removeFileSafely(row.file_path);

      await pool.query(
        `INSERT INTO activities (user_id, text, icon)
         VALUES (?, ?, 'fa-trash')`,
        [req.user.id, `Deleted resource "${row.title}"`]
      );

      res.status(200).json({ ok: true, message: 'Resource deleted successfully.' });
    } catch {
      res.status(500).json({ ok: false, message: 'Failed to delete resource.' });
    }
  }
);

export default router;
