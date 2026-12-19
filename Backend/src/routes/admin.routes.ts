import { Router, Response } from 'express';
import { ResultSetHeader, RowDataPacket } from 'mysql2';
import pool from '../config/db.js';
import {
  AuthenticatedRequest,
  requireAuth,
  requireRole,
  requireSuperAdmin,
} from '../middleware/auth.middleware.js';
import { buildAvatarUrl } from '../utils/avatarHelper.js';

const router = Router();

// Protect every route in this router with authentication + admin role
router.use(requireAuth, requireRole('admin'));

interface CountRow extends RowDataPacket {
  total: number;
}

interface DeptCountRow extends RowDataPacket {
  department: string;
  count: number;
}

interface CatCountRow extends RowDataPacket {
  category: string;
  count: number;
}

interface RecentUserRow extends RowDataPacket {
  id: number;
  full_name: string;
  usn: string;
  department: string;
  semester: number;
  created_at: Date;
}

interface ResourceModRow extends RowDataPacket {
  id: number;
  title: string;
  description: string;
  department: string;
  semester: number;
  subject: string;
  category_name: string;
  file_type: string;
  file_name: string;
  visibility: string;
  status: 'Published' | 'Removed';
  downloads: number;
  uploaded_by: number;
  uploader_name: string;
  created_at: Date;
}

interface ReportRow extends RowDataPacket {
  id: number;
  report_type: 'resource' | 'student';
  resource_id: number | null;
  resource_title: string | null;
  reported_user_id: number | null;
  reported_user_name: string | null;
  reported_user_usn: string | null;
  reported_by: number | null;
  reporter_name: string | null;
  reporter_usn: string | null;
  reason: string;
  status: 'Pending' | 'Dismissed' | 'Resolved (Removed)' | 'Resolved (Blocked)';
  created_at: Date;
  resolved_at: Date | null;
}

interface CategoryRow extends RowDataPacket {
  id: number;
  name: string;
  icon: string | null;
  description: string | null;
  is_active: number;
  created_at: Date;
}

interface UserRoleRow extends RowDataPacket {
  id: number;
  full_name: string;
  email: string;
  role: 'student' | 'admin';
  is_super_admin: number;
  is_active: number;
  created_at: Date;
}

function parsePositiveInt(value: string | string[] | undefined): number | null {
  const raw = Array.isArray(value) ? value[0] : value;
  const num = Number(raw);
  if (!Number.isInteger(num) || num <= 0) return null;
  return num;
}

/* ============================================================================
   1. ADMIN DASHBOARD SUMMARY (GET /api/v1/admin/dashboard)
   ============================================================================ */
router.get('/dashboard', async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const [[studentsCount]] = await pool.query<CountRow[]>(
      "SELECT COUNT(*) AS total FROM users WHERE role = 'student'"
    );
    const [[resourcesCount]] = await pool.query<CountRow[]>(
      'SELECT COUNT(*) AS total FROM resources'
    );
    const [[publishedCount]] = await pool.query<CountRow[]>(
      "SELECT COUNT(*) AS total FROM resources WHERE status = 'Published'"
    );
    const [[removedCount]] = await pool.query<CountRow[]>(
      "SELECT COUNT(*) AS total FROM resources WHERE status = 'Removed'"
    );
    const [[connectionsCount]] = await pool.query<CountRow[]>(
      'SELECT COUNT(*) AS total FROM connections'
    );
    const [[pendingConnCount]] = await pool.query<CountRow[]>(
      "SELECT COUNT(*) AS total FROM connections WHERE status = 'pending'"
    );
    const [[reportsCount]] = await pool.query<CountRow[]>(
      'SELECT COUNT(*) AS total FROM reports'
    );
    const [[pendingReportsCount]] = await pool.query<CountRow[]>(
      "SELECT COUNT(*) AS total FROM reports WHERE status = 'Pending'"
    );
    const [[pendingModerationCount]] = await pool.query<CountRow[]>(
      `SELECT COUNT(DISTINCT r.id) AS total
       FROM resources r
       LEFT JOIN reports rep ON rep.resource_id = r.id AND rep.status = 'Pending'
       WHERE r.status = 'Removed' OR rep.id IS NOT NULL`
    );

    const [deptRows] = await pool.query<DeptCountRow[]>(
      `SELECT sp.department, COUNT(*) AS count
       FROM users u
       JOIN student_profiles sp ON sp.user_id = u.id
       WHERE u.role = 'student'
       GROUP BY sp.department
       ORDER BY count DESC`
    );

    const [catRows] = await pool.query<CatCountRow[]>(
      `SELECT c.name AS category, COUNT(r.id) AS count
       FROM categories c
       LEFT JOIN resources r ON r.category_id = c.id
       GROUP BY c.id, c.name
       ORDER BY count DESC`
    );

    const [recentRegistrations] = await pool.query<RecentUserRow[]>(
      `SELECT u.id, u.full_name, sp.usn, sp.department, sp.semester, u.created_at
       FROM users u
       JOIN student_profiles sp ON sp.user_id = u.id
       WHERE u.role = 'student'
       ORDER BY u.created_at DESC
       LIMIT 5`
    );

    const [recentUploads] = await pool.query<ResourceModRow[]>(
      `SELECT r.id, r.title, r.department, r.semester, r.subject,
              c.name AS category_name, r.file_type, r.status, r.downloads,
              r.uploaded_by, u.full_name AS uploader_name, r.created_at
       FROM resources r
       JOIN categories c ON c.id = r.category_id
       JOIN users u ON u.id = r.uploaded_by
       ORDER BY r.created_at DESC
       LIMIT 5`
    );

    res.status(200).json({
      ok: true,
      stats: {
        totalStudents: studentsCount.total,
        totalResources: resourcesCount.total,
        publishedResources: publishedCount.total,
        removedResources: removedCount.total,
        pendingModerationResources: pendingModerationCount.total,
        totalConnections: connectionsCount.total,
        pendingConnectionRequests: pendingConnCount.total,
        totalReports: reportsCount.total,
        pendingReports: pendingReportsCount.total,
      },
      studentsByDepartment: deptRows,
      resourcesByCategory: catRows,
      recentRegistrations: recentRegistrations.map((s) => ({
        id: s.id,
        fullName: s.full_name,
        usn: s.usn,
        department: s.department,
        semester: String(s.semester),
        joinedAt: s.created_at,
      })),
      recentUploads: recentUploads.map((r) => ({
        id: r.id,
        title: r.title,
        department: r.department,
        semester: String(r.semester),
        subject: r.subject,
        category: r.category_name,
        fileType: r.file_type,
        status: r.status,
        downloads: r.downloads,
        uploadedById: r.uploaded_by,
        uploadedByName: r.uploader_name,
        uploadDate: r.created_at,
      })),
    });
  } catch {
    res.status(500).json({ ok: false, message: 'Failed to load admin dashboard.' });
  }
});

/* ============================================================================
   2. RESOURCE MODERATION
   ============================================================================ */

/**
 * GET /api/v1/admin/resources
 * Lists all resources for moderation (optional ?status=Published|Removed).
 */
router.get('/resources', async (req: AuthenticatedRequest, res: Response) => {
  const status = String(req.query.status ?? '').trim();
  const params: string[] = [];
  let where = '';

  if (status === 'Published' || status === 'Removed') {
    where = 'WHERE r.status = ?';
    params.push(status);
  }

  try {
    const [rows] = await pool.query<ResourceModRow[]>(
      `SELECT r.id, r.title, r.description, r.department, r.semester, r.subject,
              c.name AS category_name, r.file_type, r.file_name, r.visibility,
              r.status, r.downloads, r.uploaded_by, u.full_name AS uploader_name, r.created_at
       FROM resources r
       JOIN categories c ON c.id = r.category_id
       JOIN users u ON u.id = r.uploaded_by
       ${where}
       ORDER BY r.created_at DESC`,
      params
    );

    res.status(200).json({
      ok: true,
      count: rows.length,
      resources: rows.map((r) => ({
        id: r.id,
        title: r.title,
        description: r.description,
        department: r.department,
        semester: String(r.semester),
        subject: r.subject,
        category: r.category_name,
        fileType: r.file_type,
        fileName: r.file_name,
        visibility: r.visibility,
        status: r.status,
        downloads: r.downloads,
        uploadedById: r.uploaded_by,
        uploadedByName: r.uploader_name,
        uploadDate: r.created_at,
      })),
    });
  } catch {
    res.status(500).json({ ok: false, message: 'Failed to load resources for moderation.' });
  }
});

/**
 * GET /api/v1/admin/resources/pending
 * Returns resources awaiting moderation (resources with Pending reports or Removed status).
 */
router.get('/resources/pending', async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const [rows] = await pool.query<ResourceModRow[]>(
      `SELECT DISTINCT r.id, r.title, r.description, r.department, r.semester, r.subject,
              c.name AS category_name, r.file_type, r.file_name, r.visibility,
              r.status, r.downloads, r.uploaded_by, u.full_name AS uploader_name, r.created_at
       FROM resources r
       JOIN categories c ON c.id = r.category_id
       JOIN users u ON u.id = r.uploaded_by
       LEFT JOIN reports rep ON rep.resource_id = r.id AND rep.status = 'Pending'
       WHERE r.status = 'Removed' OR rep.id IS NOT NULL
       ORDER BY r.created_at DESC`
    );

    res.status(200).json({
      ok: true,
      count: rows.length,
      resources: rows.map((r) => ({
        id: r.id,
        title: r.title,
        department: r.department,
        semester: String(r.semester),
        subject: r.subject,
        category: r.category_name,
        fileType: r.file_type,
        status: r.status,
        uploadedByName: r.uploader_name,
        uploadDate: r.created_at,
      })),
    });
  } catch {
    res.status(500).json({ ok: false, message: 'Failed to load pending resources.' });
  }
});

/**
 * PUT /api/v1/admin/resources/:resourceId/approve
 * Approves (sets status = 'Published') a resource.
 */
router.put('/resources/:resourceId/approve', async (req: AuthenticatedRequest, res: Response) => {
  const resourceId = parsePositiveInt(req.params.resourceId);
  if (!resourceId) {
    res.status(400).json({ ok: false, message: 'Invalid resource ID.' });
    return;
  }

  try {
    const [rows] = await pool.query<ResourceModRow[]>(
      'SELECT id, status FROM resources WHERE id = ? LIMIT 1',
      [resourceId]
    );
    const resource = rows[0];
    if (!resource) {
      res.status(404).json({ ok: false, message: 'Resource not found.' });
      return;
    }

    if (resource.status === 'Published') {
      res.status(409).json({ ok: false, message: 'Resource is already published.' });
      return;
    }

    await pool.query("UPDATE resources SET status = 'Published' WHERE id = ?", [resourceId]);

    res.status(200).json({
      ok: true,
      message: 'Resource approved and published.',
      status: 'Published',
    });
  } catch {
    res.status(500).json({ ok: false, message: 'Failed to approve resource.' });
  }
});

/**
 * PUT /api/v1/admin/resources/:resourceId/reject
 * Rejects (sets status = 'Removed') a resource.
 */
router.put('/resources/:resourceId/reject', async (req: AuthenticatedRequest, res: Response) => {
  const resourceId = parsePositiveInt(req.params.resourceId);
  if (!resourceId) {
    res.status(400).json({ ok: false, message: 'Invalid resource ID.' });
    return;
  }

  try {
    const [rows] = await pool.query<ResourceModRow[]>(
      'SELECT id, status FROM resources WHERE id = ? LIMIT 1',
      [resourceId]
    );
    const resource = rows[0];
    if (!resource) {
      res.status(404).json({ ok: false, message: 'Resource not found.' });
      return;
    }

    if (resource.status === 'Removed') {
      res.status(409).json({ ok: false, message: 'Resource is already rejected/removed.' });
      return;
    }

    await pool.query("UPDATE resources SET status = 'Removed' WHERE id = ?", [resourceId]);

    res.status(200).json({
      ok: true,
      message: 'Resource rejected and removed from public view.',
      status: 'Removed',
    });
  } catch {
    res.status(500).json({ ok: false, message: 'Failed to reject resource.' });
  }
});

/* ============================================================================
   3. REPORT MANAGEMENT
   ============================================================================ */

const VALID_REPORT_STATUSES = new Set([
  'Pending',
  'Dismissed',
  'Resolved (Removed)',
  'Resolved (Blocked)',
]);

function formatAdminReport(r: ReportRow) {
  const reportType = r.report_type || 'resource';
  const reportedTarget =
    reportType === 'student'
      ? r.reported_user_name
        ? `${r.reported_user_name}${r.reported_user_usn ? ` (${r.reported_user_usn})` : ''}`
        : 'Unknown Student'
      : r.resource_title || 'Unknown Resource';

  return {
    id: r.id,
    reportType,
    resourceId: r.resource_id,
    resourceTitle: r.resource_title,
    reportedUserId: r.reported_user_id,
    reportedUserName: r.reported_user_name,
    reportedUserUsn: r.reported_user_usn,
    reportedTarget,
    reportedById: r.reported_by,
    reportedBy: r.reporter_name
      ? `${r.reporter_name}${r.reporter_usn ? ` (${r.reporter_usn})` : ''}`
      : 'Unknown',
    reason: r.reason,
    status: r.status,
    reportedAt: r.created_at,
    resolvedAt: r.resolved_at,
  };
}

/**
 * GET /api/v1/admin/reports
 */
router.get('/reports', async (req: AuthenticatedRequest, res: Response) => {
  const status = String(req.query.status ?? '').trim();
  const reportType = String(req.query.type ?? '').trim().toLowerCase();
  const conditions: string[] = [];
  const params: string[] = [];

  if (VALID_REPORT_STATUSES.has(status)) {
    conditions.push('rep.status = ?');
    params.push(status);
  }
  if (reportType === 'resource' || reportType === 'student') {
    conditions.push('rep.report_type = ?');
    params.push(reportType);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  try {
    const [rows] = await pool.query<ReportRow[]>(
      `SELECT rep.id, rep.report_type, rep.resource_id, rep.resource_title,
              rep.reported_user_id, ru.full_name AS reported_user_name, rsp.usn AS reported_user_usn,
              rep.reported_by, u.full_name AS reporter_name, sp.usn AS reporter_usn,
              rep.reason, rep.status, rep.created_at, rep.resolved_at
       FROM reports rep
       LEFT JOIN users u ON u.id = rep.reported_by
       LEFT JOIN student_profiles sp ON sp.user_id = u.id
       LEFT JOIN users ru ON ru.id = rep.reported_user_id
       LEFT JOIN student_profiles rsp ON rsp.user_id = ru.id
       ${where}
       ORDER BY rep.created_at DESC, rep.id DESC`,
      params
    );

    res.status(200).json({
      ok: true,
      count: rows.length,
      reports: rows.map(formatAdminReport),
    });
  } catch {
    res.status(500).json({ ok: false, message: 'Failed to load reports.' });
  }
});

/**
 * GET /api/v1/admin/reports/:reportId
 */
router.get('/reports/:reportId', async (req: AuthenticatedRequest, res: Response) => {
  const reportId = parsePositiveInt(req.params.reportId);
  if (!reportId) {
    res.status(400).json({ ok: false, message: 'Invalid report ID.' });
    return;
  }

  try {
    const [rows] = await pool.query<ReportRow[]>(
      `SELECT rep.id, rep.report_type, rep.resource_id, rep.resource_title,
              rep.reported_user_id, ru.full_name AS reported_user_name, rsp.usn AS reported_user_usn,
              rep.reported_by, u.full_name AS reporter_name, sp.usn AS reporter_usn,
              rep.reason, rep.status, rep.created_at, rep.resolved_at
       FROM reports rep
       LEFT JOIN users u ON u.id = rep.reported_by
       LEFT JOIN student_profiles sp ON sp.user_id = u.id
       LEFT JOIN users ru ON ru.id = rep.reported_user_id
       LEFT JOIN student_profiles rsp ON rsp.user_id = ru.id
       WHERE rep.id = ?
       LIMIT 1`,
      [reportId]
    );
    const r = rows[0];
    if (!r) {
      res.status(404).json({ ok: false, message: 'Report not found.' });
      return;
    }

    res.status(200).json({
      ok: true,
      report: formatAdminReport(r),
    });
  } catch {
    res.status(500).json({ ok: false, message: 'Failed to load report details.' });
  }
});

/**
 * PUT /api/v1/admin/reports/:reportId
 * Resolves a resource report ('Dismissed' | 'Resolved (Removed)')
 * or a student report ('Dismissed' | 'Resolved (Blocked)').
 */
router.put('/reports/:reportId', async (req: AuthenticatedRequest, res: Response) => {
  const reportId = parsePositiveInt(req.params.reportId);
  if (!reportId) {
    res.status(400).json({ ok: false, message: 'Invalid report ID.' });
    return;
  }

  const nextStatus = String(req.body.status ?? '').trim();
  if (
    nextStatus !== 'Dismissed' &&
    nextStatus !== 'Resolved (Removed)' &&
    nextStatus !== 'Resolved (Blocked)'
  ) {
    res.status(400).json({
      ok: false,
      message:
        "Report status must be 'Dismissed', 'Resolved (Removed)', or 'Resolved (Blocked)'.",
    });
    return;
  }

  const connection = await pool.getConnection();
  let inTx = false;
  try {
    await connection.beginTransaction();
    inTx = true;

    const [rows] = await connection.query<ReportRow[]>(
      'SELECT id, report_type, resource_id, reported_user_id, status FROM reports WHERE id = ? LIMIT 1 FOR UPDATE',
      [reportId]
    );
    const report = rows[0];
    if (!report) {
      await connection.rollback();
      inTx = false;
      res.status(404).json({ ok: false, message: 'Report not found.' });
      return;
    }

    if (report.status !== 'Pending') {
      await connection.rollback();
      inTx = false;
      res.status(409).json({ ok: false, message: 'This report has already been resolved.' });
      return;
    }

    const reportType = report.report_type || 'resource';
    if (reportType === 'resource' && nextStatus === 'Resolved (Blocked)') {
      await connection.rollback();
      inTx = false;
      res.status(400).json({
        ok: false,
        message: 'Cannot block a user from a resource report.',
      });
      return;
    }
    if (reportType === 'student' && nextStatus === 'Resolved (Removed)') {
      await connection.rollback();
      inTx = false;
      res.status(400).json({
        ok: false,
        message: 'Cannot remove a resource from a student report.',
      });
      return;
    }

    if (nextStatus === 'Resolved (Blocked)') {
      if (!report.reported_user_id) {
        await connection.rollback();
        inTx = false;
        res.status(404).json({ ok: false, message: 'Reported student account not found.' });
        return;
      }
      if (req.user && report.reported_user_id === req.user.id) {
        await connection.rollback();
        inTx = false;
        res.status(400).json({ ok: false, message: 'You cannot block your own account.' });
        return;
      }

      const [targetRows] = await connection.query<UserRoleRow[]>(
        'SELECT id, role FROM users WHERE id = ? LIMIT 1 FOR UPDATE',
        [report.reported_user_id]
      );
      const targetUser = targetRows[0];
      if (!targetUser) {
        await connection.rollback();
        inTx = false;
        res.status(404).json({ ok: false, message: 'Reported student account not found.' });
        return;
      }
      if (targetUser.role !== 'student') {
        await connection.rollback();
        inTx = false;
        res.status(403).json({
          ok: false,
          message: 'Forbidden: administrator accounts cannot be blocked.',
        });
        return;
      }

      await connection.query("UPDATE users SET is_active = FALSE WHERE id = ? AND role = 'student'", [
        report.reported_user_id,
      ]);
    }

    if (nextStatus === 'Resolved (Removed)' && report.resource_id) {
      await connection.query("UPDATE resources SET status = 'Removed' WHERE id = ?", [
        report.resource_id,
      ]);
    }

    await connection.query('UPDATE reports SET status = ?, resolved_at = NOW() WHERE id = ?', [
      nextStatus,
      reportId,
    ]);

    await connection.commit();
    inTx = false;

    res.status(200).json({
      ok: true,
      message: `Report marked as ${nextStatus}.`,
      status: nextStatus,
      reportType,
    });
  } catch {
    if (inTx) {
      await connection.rollback().catch(() => {});
    }
    res.status(500).json({ ok: false, message: 'Failed to update report.' });
  } finally {
    connection.release();
  }
});

/* ============================================================================
   4. CATEGORY MANAGEMENT
   ============================================================================ */

/**
 * GET /api/v1/admin/categories
 */
router.get('/categories', async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const [rows] = await pool.query<CategoryRow[]>(
      'SELECT id, name, icon, description, is_active, created_at FROM categories ORDER BY id ASC'
    );

    res.status(200).json({
      ok: true,
      count: rows.length,
      categories: rows.map((c) => ({
        id: c.id,
        name: c.name,
        icon: c.icon || 'fa-folder',
        description: c.description || '',
        active: Boolean(c.is_active),
        createdAt: c.created_at,
      })),
    });
  } catch {
    res.status(500).json({ ok: false, message: 'Failed to load categories.' });
  }
});

/**
 * POST /api/v1/admin/categories
 */
router.post('/categories', async (req: AuthenticatedRequest, res: Response) => {
  const name = String(req.body.name ?? '').trim();
  const description = String(req.body.description ?? '').trim();
  const icon = String(req.body.icon ?? 'fa-folder').trim();

  if (!name || name.length > 100) {
    res.status(400).json({ ok: false, message: 'Category name is required (max 100 characters).' });
    return;
  }

  try {
    const [existing] = await pool.query<CategoryRow[]>(
      'SELECT id FROM categories WHERE LOWER(name) = LOWER(?) LIMIT 1',
      [name]
    );
    if (existing.length > 0) {
      res.status(409).json({ ok: false, message: 'A category with this name already exists.' });
      return;
    }

    const [result] = await pool.query<ResultSetHeader>(
      'INSERT INTO categories (name, icon, description, is_active) VALUES (?, ?, ?, TRUE)',
      [name, icon || 'fa-folder', description || null]
    );

    res.status(201).json({
      ok: true,
      message: 'Category added.',
      category: {
        id: result.insertId,
        name,
        icon: icon || 'fa-folder',
        description,
        active: true,
      },
    });
  } catch {
    res.status(500).json({ ok: false, message: 'Failed to create category.' });
  }
});

/**
 * PUT /api/v1/admin/categories/:categoryId
 */
router.put('/categories/:categoryId', async (req: AuthenticatedRequest, res: Response) => {
  const categoryId = parsePositiveInt(req.params.categoryId);
  if (!categoryId) {
    res.status(400).json({ ok: false, message: 'Invalid category ID.' });
    return;
  }

  try {
    const [rows] = await pool.query<CategoryRow[]>(
      'SELECT id, name, icon, description, is_active FROM categories WHERE id = ? LIMIT 1',
      [categoryId]
    );
    const existing = rows[0];
    if (!existing) {
      res.status(404).json({ ok: false, message: 'Category not found.' });
      return;
    }

    const name =
      req.body.name !== undefined ? String(req.body.name).trim() : existing.name;
    const description =
      req.body.description !== undefined
        ? String(req.body.description).trim()
        : existing.description || '';
    const icon =
      req.body.icon !== undefined ? String(req.body.icon).trim() : existing.icon || 'fa-folder';
    const isActive =
      req.body.active !== undefined ? Boolean(req.body.active) : Boolean(existing.is_active);

    if (!name || name.length > 100) {
      res.status(400).json({ ok: false, message: 'Category name is required (max 100 characters).' });
      return;
    }

    const [duplicate] = await pool.query<CategoryRow[]>(
      'SELECT id FROM categories WHERE LOWER(name) = LOWER(?) AND id != ? LIMIT 1',
      [name, categoryId]
    );
    if (duplicate.length > 0) {
      res.status(409).json({ ok: false, message: 'Another category already uses this name.' });
      return;
    }

    await pool.query(
      'UPDATE categories SET name = ?, icon = ?, description = ?, is_active = ? WHERE id = ?',
      [name, icon, description || null, isActive, categoryId]
    );

    res.status(200).json({
      ok: true,
      message: 'Category updated.',
      category: {
        id: categoryId,
        name,
        icon,
        description,
        active: isActive,
      },
    });
  } catch {
    res.status(500).json({ ok: false, message: 'Failed to update category.' });
  }
});

/**
 * DELETE /api/v1/admin/categories/:categoryId
 * Safely deletes a category only if no existing resources reference it.
 */
router.delete('/categories/:categoryId', async (req: AuthenticatedRequest, res: Response) => {
  const categoryId = parsePositiveInt(req.params.categoryId);
  if (!categoryId) {
    res.status(400).json({ ok: false, message: 'Invalid category ID.' });
    return;
  }

  try {
    const [rows] = await pool.query<CategoryRow[]>(
      'SELECT id FROM categories WHERE id = ? LIMIT 1',
      [categoryId]
    );
    if (rows.length === 0) {
      res.status(404).json({ ok: false, message: 'Category not found.' });
      return;
    }

    const [[usage]] = await pool.query<CountRow[]>(
      'SELECT COUNT(*) AS total FROM resources WHERE category_id = ?',
      [categoryId]
    );
    if (usage.total > 0) {
      res.status(409).json({
        ok: false,
        message: 'Cannot delete category because existing resources reference it. Disable it instead.',
      });
      return;
    }

    await pool.query('DELETE FROM categories WHERE id = ?', [categoryId]);
    res.status(200).json({ ok: true, message: 'Category deleted.' });
  } catch {
    res.status(500).json({ ok: false, message: 'Failed to delete category.' });
  }
});

/* ============================================================================
   5. STUDENT ACCOUNT MANAGEMENT (LIST, BLOCK, UNBLOCK)
   ============================================================================ */

interface StudentAdminRow extends RowDataPacket {
  id: number;
  full_name: string;
  email: string;
  is_active: number;
  created_at: Date;
  usn: string;
  department: string;
  semester: number;
  avatar_path: string | null;
}

/**
 * GET /api/v1/admin/students
 * Lists student accounts with optional ?q= search by name, USN, email, or department.
 */
router.get('/students', async (req: AuthenticatedRequest, res: Response) => {
  const q = String(req.query.q ?? '').trim();
  const params: string[] = [];
  let searchWhere = '';

  if (q) {
    const like = `%${q}%`;
    searchWhere =
      'AND (u.full_name LIKE ? OR u.email LIKE ? OR sp.usn LIKE ? OR sp.department LIKE ?)';
    params.push(like, like, like, like);
  }

  try {
    const [rows] = await pool.query<StudentAdminRow[]>(
      `SELECT u.id, u.full_name, u.email, u.is_active, u.created_at,
              sp.usn, sp.department, sp.semester, sp.avatar_path
       FROM users u
       JOIN student_profiles sp ON sp.user_id = u.id
       WHERE u.role = 'student' ${searchWhere}
       ORDER BY u.created_at DESC, u.id DESC`,
      params
    );

    res.status(200).json({
      ok: true,
      count: rows.length,
      students: rows.map((s) => ({
        id: s.id,
        fullName: s.full_name,
        email: s.email,
        usn: s.usn,
        department: s.department,
        semester: String(s.semester),
        avatar: buildAvatarUrl(s.id, s.avatar_path),
        isActive: Boolean(s.is_active),
        status: s.is_active ? 'Active' : 'Blocked',
        joinedAt: s.created_at,
      })),
    });
  } catch {
    res.status(500).json({ ok: false, message: 'Failed to load student accounts.' });
  }
});

/**
 * PUT /api/v1/admin/users/:userId/block
 * Temporarily blocks a student account (sets is_active = 0).
 * Never allows blocking yourself or another administrator.
 */
router.put('/users/:userId/block', async (req: AuthenticatedRequest, res: Response) => {
  if (!req.user) {
    res.status(401).json({ ok: false, message: 'Authentication required.' });
    return;
  }

  const targetUserId = parsePositiveInt(req.params.userId);
  if (!targetUserId) {
    res.status(400).json({ ok: false, message: 'Invalid user ID.' });
    return;
  }

  if (targetUserId === req.user.id) {
    res.status(400).json({ ok: false, message: 'You cannot block your own account.' });
    return;
  }

  try {
    const [rows] = await pool.query<UserRoleRow[]>(
      'SELECT id, full_name, email, role, is_active FROM users WHERE id = ? LIMIT 1',
      [targetUserId]
    );
    const target = rows[0];
    if (!target) {
      res.status(404).json({ ok: false, message: 'Student account not found.' });
      return;
    }

    if (target.role !== 'student') {
      res.status(403).json({
        ok: false,
        message: 'Forbidden: administrator accounts cannot be blocked.',
      });
      return;
    }

    if (!target.is_active) {
      res.status(409).json({ ok: false, message: 'Student account is already blocked.' });
      return;
    }

    await pool.query("UPDATE users SET is_active = FALSE WHERE id = ? AND role = 'student'", [
      targetUserId,
    ]);

    res.status(200).json({
      ok: true,
      message: `${target.full_name} has been blocked.`,
      user: {
        id: target.id,
        fullName: target.full_name,
        isActive: false,
        status: 'Blocked',
      },
    });
  } catch {
    res.status(500).json({ ok: false, message: 'Failed to block student account.' });
  }
});

/**
 * PUT /api/v1/admin/users/:userId/unblock
 * Unblocks a blocked student account (sets is_active = 1).
 */
router.put('/users/:userId/unblock', async (req: AuthenticatedRequest, res: Response) => {
  if (!req.user) {
    res.status(401).json({ ok: false, message: 'Authentication required.' });
    return;
  }

  const targetUserId = parsePositiveInt(req.params.userId);
  if (!targetUserId) {
    res.status(400).json({ ok: false, message: 'Invalid user ID.' });
    return;
  }

  if (targetUserId === req.user.id) {
    res.status(400).json({ ok: false, message: 'You cannot unblock your own account.' });
    return;
  }

  try {
    const [rows] = await pool.query<UserRoleRow[]>(
      'SELECT id, full_name, email, role, is_active FROM users WHERE id = ? LIMIT 1',
      [targetUserId]
    );
    const target = rows[0];
    if (!target) {
      res.status(404).json({ ok: false, message: 'Student account not found.' });
      return;
    }

    if (target.role !== 'student') {
      res.status(403).json({
        ok: false,
        message: 'Forbidden: only student accounts can be unblocked here.',
      });
      return;
    }

    if (target.is_active) {
      res.status(409).json({ ok: false, message: 'Student account is already active.' });
      return;
    }

    await pool.query("UPDATE users SET is_active = TRUE WHERE id = ? AND role = 'student'", [
      targetUserId,
    ]);

    res.status(200).json({
      ok: true,
      message: `${target.full_name} has been unblocked.`,
      user: {
        id: target.id,
        fullName: target.full_name,
        isActive: true,
        status: 'Active',
      },
    });
  } catch {
    res.status(500).json({ ok: false, message: 'Failed to unblock student account.' });
  }
});

/* ============================================================================
   6. ADMIN ACCOUNT & ROLE MANAGEMENT
   ============================================================================ */

/**
 * GET /api/v1/admin/admins
 * Lists all current admin accounts (Super Admin only, without password hashes).
 */
router.get('/admins', requireSuperAdmin, async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const [rows] = await pool.query<UserRoleRow[]>(
      `SELECT id, full_name, email, role, is_super_admin, is_active, created_at
       FROM users
       WHERE role = 'admin'
       ORDER BY is_super_admin DESC, created_at ASC`
    );

    res.status(200).json({
      ok: true,
      count: rows.length,
      admins: rows.map((a) => ({
        id: a.id,
        fullName: a.full_name,
        email: a.email,
        role: a.role,
        isSuperAdmin: Boolean(a.is_super_admin),
        active: Boolean(a.is_active),
        createdAt: a.created_at,
      })),
    });
  } catch {
    res.status(500).json({ ok: false, message: 'Failed to load admin accounts.' });
  }
});

/**
 * PUT /api/v1/admin/users/:userId/promote
 * Promotes an existing active student account to ordinary admin (Super Admin only).
 */
router.put(
  '/users/:userId/promote',
  requireSuperAdmin,
  async (req: AuthenticatedRequest, res: Response) => {
    if (!req.user) {
      res.status(401).json({ ok: false, message: 'Authentication required.' });
      return;
    }

    const targetUserId = parsePositiveInt(req.params.userId);
    if (!targetUserId) {
      res.status(400).json({ ok: false, message: 'Invalid user ID.' });
      return;
    }

    if (targetUserId === req.user.id) {
      res.status(400).json({ ok: false, message: 'You cannot change your own role.' });
      return;
    }

    try {
      const [rows] = await pool.query<UserRoleRow[]>(
        'SELECT id, full_name, email, role, is_super_admin, is_active FROM users WHERE id = ? LIMIT 1',
        [targetUserId]
      );
      const target = rows[0];
      if (!target) {
        res.status(404).json({ ok: false, message: 'User not found.' });
        return;
      }

      if (!target.is_active) {
        res.status(400).json({ ok: false, message: 'Cannot promote an inactive/blocked account.' });
        return;
      }

      if (target.role === 'admin') {
        res.status(409).json({ ok: false, message: 'User is already an administrator.' });
        return;
      }

      await pool.query(
        "UPDATE users SET role = 'admin', is_super_admin = FALSE WHERE id = ?",
        [targetUserId]
      );

      res.status(200).json({
        ok: true,
        message: `${target.full_name} has been promoted to admin.`,
        user: {
          id: target.id,
          fullName: target.full_name,
          email: target.email,
          role: 'admin',
          isSuperAdmin: false,
        },
      });
    } catch {
      res.status(500).json({ ok: false, message: 'Failed to promote user.' });
    }
  }
);

/**
 * PUT /api/v1/admin/users/:userId/demote
 * Demotes an ordinary admin back to student (Super Admin only).
 * Prevents self-demotion and protects Super Admin accounts from demotion.
 */
router.put(
  '/users/:userId/demote',
  requireSuperAdmin,
  async (req: AuthenticatedRequest, res: Response) => {
    if (!req.user) {
      res.status(401).json({ ok: false, message: 'Authentication required.' });
      return;
    }

    const targetUserId = parsePositiveInt(req.params.userId);
    if (!targetUserId) {
      res.status(400).json({ ok: false, message: 'Invalid user ID.' });
      return;
    }

    if (targetUserId === req.user.id) {
      res.status(400).json({ ok: false, message: 'You cannot demote your own account.' });
      return;
    }

    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();

      const [rows] = await connection.query<UserRoleRow[]>(
        'SELECT id, full_name, email, role, is_super_admin, is_active FROM users WHERE id = ? LIMIT 1 FOR UPDATE',
        [targetUserId]
      );
      const target = rows[0];
      if (!target) {
        await connection.rollback();
        res.status(404).json({ ok: false, message: 'User not found.' });
        return;
      }

      if (target.role !== 'admin') {
        await connection.rollback();
        res.status(400).json({ ok: false, message: 'User is not an administrator.' });
        return;
      }

      if (target.is_super_admin) {
        await connection.rollback();
        res.status(403).json({
          ok: false,
          message: 'Forbidden: a Super Admin account cannot be demoted.',
        });
        return;
      }

      const [[adminCountRow]] = await connection.query<CountRow[]>(
        "SELECT COUNT(*) AS total FROM users WHERE role = 'admin' AND is_active = TRUE FOR UPDATE"
      );
      if (adminCountRow.total <= 1) {
        await connection.rollback();
        res.status(400).json({
          ok: false,
          message: 'Cannot demote the last remaining administrator.',
        });
        return;
      }

      await connection.query(
        "UPDATE users SET role = 'student', is_super_admin = FALSE WHERE id = ?",
        [targetUserId]
      );
      await connection.commit();

      res.status(200).json({
        ok: true,
        message: `${target.full_name} has been demoted to student.`,
        user: {
          id: target.id,
          fullName: target.full_name,
          email: target.email,
          role: 'student',
          isSuperAdmin: false,
        },
      });
    } catch {
      await connection.rollback();
      res.status(500).json({ ok: false, message: 'Failed to demote administrator.' });
    } finally {
      connection.release();
    }
  }
);

export default router;
