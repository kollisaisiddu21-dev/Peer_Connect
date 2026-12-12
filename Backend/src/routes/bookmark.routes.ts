import { Router, Response } from 'express';
import { ResultSetHeader, RowDataPacket } from 'mysql2';
import pool from '../config/db.js';
import {
  AuthenticatedRequest,
  requireAuth,
  requireRole,
} from '../middleware/auth.middleware.js';

const router = Router();

interface BookmarkResourceRow extends RowDataPacket {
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
  file_size: number;
  visibility: 'Public' | 'Department Only' | 'Private';
  status: 'Published' | 'Removed';
  downloads: number;
  uploaded_by: number;
  uploader_name: string;
  uploader_usn: string | null;
  uploader_department: string | null;
  created_at: Date;
  bookmarked_at: Date;
}

interface ResourceAccessRow extends RowDataPacket {
  id: number;
  title: string;
  department: string;
  visibility: 'Public' | 'Department Only' | 'Private';
  status: 'Published' | 'Removed';
  uploaded_by: number;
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

async function getStudentDepartment(userId: number): Promise<string | null> {
  const [rows] = await pool.query<DeptRow[]>(
    'SELECT department FROM student_profiles WHERE user_id = ? LIMIT 1',
    [userId]
  );
  return rows[0]?.department ?? null;
}

/* ============================================================================
   1. GET MY BOOKMARKS (GET /api/v1/bookmarks)
   ============================================================================ */
router.get(
  '/',
  requireAuth,
  requireRole('student'),
  async (req: AuthenticatedRequest, res: Response) => {
    if (!req.user) {
      res.status(401).json({ ok: false, message: 'Authentication required.' });
      return;
    }

    try {
      const userId = req.user.id;
      const userDept = await getStudentDepartment(userId);

      const visibilityClause = userDept
        ? "(r.visibility = 'Public' OR r.uploaded_by = ? OR (r.visibility = 'Department Only' AND r.department = ?))"
        : "(r.visibility = 'Public' OR r.uploaded_by = ?)";

      const params: Array<string | number> = userDept
        ? [userId, userId, userDept]
        : [userId, userId];

      const [rows] = await pool.query<BookmarkResourceRow[]>(
        `SELECT r.id, r.title, r.description, r.department, r.semester, r.subject,
                r.category_id, c.name AS category_name,
                r.file_type, r.file_name, r.file_size,
                r.visibility, r.status, r.downloads,
                r.uploaded_by, u.full_name AS uploader_name,
                sp.usn AS uploader_usn, sp.department AS uploader_department,
                r.created_at, b.created_at AS bookmarked_at
         FROM bookmarks b
         JOIN resources r ON r.id = b.resource_id
         JOIN categories c ON c.id = r.category_id
         JOIN users u ON u.id = r.uploaded_by
         LEFT JOIN student_profiles sp ON sp.user_id = u.id
         WHERE b.user_id = ?
           AND r.status = 'Published'
           AND ${visibilityClause}
         ORDER BY b.created_at DESC`,
        params
      );

      const bookmarks = rows.map((row) => ({
        id: row.id,
        resourceId: row.id,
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
        visibility: row.visibility,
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
        bookmarkedAt: row.bookmarked_at,
      }));

      res.status(200).json({
        ok: true,
        count: bookmarks.length,
        bookmarks,
      });
    } catch {
      res.status(500).json({ ok: false, message: 'Failed to load bookmarks.' });
    }
  }
);

/* ============================================================================
   2. ADD A BOOKMARK (POST /api/v1/bookmarks/:resourceId)
   ============================================================================ */
router.post(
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

    const userId = req.user.id;

    try {
      const [rows] = await pool.query<ResourceAccessRow[]>(
        `SELECT id, title, department, visibility, status, uploaded_by
         FROM resources
         WHERE id = ?
         LIMIT 1`,
        [resourceId]
      );
      const resource = rows[0];

      if (!resource || resource.status !== 'Published') {
        res.status(404).json({ ok: false, message: 'Resource not found.' });
        return;
      }

      // Enforce visibility rules
      if (resource.visibility === 'Private' && resource.uploaded_by !== userId) {
        res.status(403).json({
          ok: false,
          message: 'Forbidden: you cannot bookmark a private resource.',
        });
        return;
      }

      if (resource.visibility === 'Department Only' && resource.uploaded_by !== userId) {
        const userDept = await getStudentDepartment(userId);
        if (!userDept || userDept !== resource.department) {
          res.status(403).json({
            ok: false,
            message: 'Forbidden: this resource is restricted to its department.',
          });
          return;
        }
      }

      // Check for duplicate bookmark
      const [existing] = await pool.query<RowDataPacket[]>(
        'SELECT 1 FROM bookmarks WHERE user_id = ? AND resource_id = ? LIMIT 1',
        [userId, resourceId]
      );
      if (existing.length > 0) {
        res.status(409).json({
          ok: false,
          message: 'Resource is already bookmarked.',
        });
        return;
      }

      await pool.query(
        'INSERT INTO bookmarks (user_id, resource_id) VALUES (?, ?)',
        [userId, resourceId]
      );

      await pool.query(
        `INSERT INTO activities (user_id, text, icon)
         VALUES (?, ?, 'fa-bookmark')`,
        [userId, `Bookmarked "${resource.title}"`]
      );

      res.status(201).json({
        ok: true,
        message: 'Resource bookmarked successfully.',
        bookmark: {
          userId,
          resourceId,
        },
      });
    } catch {
      res.status(500).json({ ok: false, message: 'Failed to add bookmark.' });
    }
  }
);

/* ============================================================================
   3. REMOVE A BOOKMARK (DELETE /api/v1/bookmarks/:resourceId)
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
      const [result] = await pool.query<ResultSetHeader>(
        'DELETE FROM bookmarks WHERE user_id = ? AND resource_id = ?',
        [req.user.id, resourceId]
      );

      if (result.affectedRows === 0) {
        res.status(404).json({ ok: false, message: 'Bookmark not found.' });
        return;
      }

      res.status(200).json({
        ok: true,
        message: 'Bookmark removed successfully.',
      });
    } catch {
      res.status(500).json({ ok: false, message: 'Failed to remove bookmark.' });
    }
  }
);

export default router;
