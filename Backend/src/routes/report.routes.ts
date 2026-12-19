import { Router, Response } from 'express';
import { ResultSetHeader, RowDataPacket } from 'mysql2';
import pool from '../config/db.js';
import {
  AuthenticatedRequest,
  requireAuth,
  requireRole,
} from '../middleware/auth.middleware.js';

const router = Router();

/** Returns true when a MySQL/TiDB error represents a unique-constraint violation. */
function isDuplicateKeyError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const dbErr = err as { code?: unknown; errno?: unknown };
  return dbErr.code === 'ER_DUP_ENTRY' || dbErr.errno === 1062;
}

interface ResourceTargetRow extends RowDataPacket {
  id: number;
  title: string;
  department: string;
  visibility: 'Public' | 'Department Only' | 'Private';
  status: 'Published' | 'Removed';
  uploaded_by: number;
}

interface StudentTargetRow extends RowDataPacket {
  id: number;
  full_name: string;
  role: 'student' | 'admin';
  is_active: number;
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

function buildValidatedReason(
  rawReason: unknown,
  rawDetails: unknown
): { ok: true; value: string } | { ok: false; message: string } {
  const reason = String(rawReason ?? '').trim();
  const details = String(rawDetails ?? '').trim();

  if (reason.length < 5 || reason.length > 500) {
    return {
      ok: false,
      message: 'Please provide a reporting reason between 5 and 500 characters.',
    };
  }
  if (details.length > 1000) {
    return {
      ok: false,
      message: 'Additional details must not exceed 1000 characters.',
    };
  }

  return {
    ok: true,
    value: details ? `${reason} — ${details}` : reason,
  };
}

/* ============================================================================
   1. REPORT A RESOURCE (POST /api/v1/reports/resources/:resourceId)
   ============================================================================ */
router.post(
  '/resources/:resourceId',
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

    const reasonCheck = buildValidatedReason(req.body?.reason, req.body?.details);
    if (!reasonCheck.ok) {
      res.status(400).json({ ok: false, message: reasonCheck.message });
      return;
    }

    const reporterId = req.user.id;
    const connection = await pool.getConnection();
    let inTx = false;

    try {
      const [resourceRows] = await connection.query<ResourceTargetRow[]>(
        `SELECT id, title, department, visibility, status, uploaded_by
         FROM resources
         WHERE id = ?
         LIMIT 1`,
        [resourceId]
      );
      const resource = resourceRows[0];

      if (!resource || resource.status !== 'Published') {
        res.status(404).json({ ok: false, message: 'Resource not found.' });
        return;
      }

      if (resource.uploaded_by === reporterId) {
        res.status(400).json({
          ok: false,
          message: 'You cannot report your own resource.',
        });
        return;
      }

      if (resource.visibility === 'Private') {
        res.status(403).json({
          ok: false,
          message: 'Forbidden: you do not have access to this resource.',
        });
        return;
      }

      if (resource.visibility === 'Department Only') {
        const [deptRows] = await connection.query<DeptRow[]>(
          'SELECT department FROM student_profiles WHERE user_id = ? LIMIT 1',
          [reporterId]
        );
        const reporterDept = deptRows[0]?.department || null;
        if (!reporterDept || reporterDept.toUpperCase() !== resource.department.toUpperCase()) {
          res.status(403).json({
            ok: false,
            message: 'Forbidden: this resource is restricted to its department.',
          });
          return;
        }
      }

      await connection.beginTransaction();
      inTx = true;

      // Serialize concurrent report submissions by the same reporter
      await connection.query<RowDataPacket[]>(
        'SELECT id FROM users WHERE id = ? FOR UPDATE',
        [reporterId]
      );

      const [dupRows] = await connection.query<RowDataPacket[]>(
        `SELECT id
         FROM reports
         WHERE reported_by = ?
           AND report_type = 'resource'
           AND resource_id = ?
           AND status = 'Pending'
         LIMIT 1`,
        [reporterId, resourceId]
      );

      if (dupRows.length > 0) {
        await connection.rollback();
        inTx = false;
        res.status(409).json({
          ok: false,
          message: 'You have already submitted a pending report for this resource.',
        });
        return;
      }

      const [insertRes] = await connection.query<ResultSetHeader>(
        `INSERT INTO reports
         (report_type, resource_id, resource_title, reported_user_id, reported_by, reason, status)
         VALUES ('resource', ?, ?, NULL, ?, ?, 'Pending')`,
        [resourceId, resource.title, reporterId, reasonCheck.value]
      );

      await connection.commit();
      inTx = false;

      res.status(201).json({
        ok: true,
        message: 'Resource report submitted for administrator review.',
        report: {
          id: insertRes.insertId,
          reportType: 'resource',
          resourceId,
          resourceTitle: resource.title,
          status: 'Pending',
        },
      });
    } catch (err: unknown) {
      if (inTx) {
        await connection.rollback().catch(() => {});
      }
      if (isDuplicateKeyError(err)) {
        res.status(409).json({
          ok: false,
          message: 'You have already reported this resource and it is still pending review.',
        });
        return;
      }
      res.status(500).json({ ok: false, message: 'Failed to submit resource report.' });
    } finally {
      connection.release();
    }
  }
);

/* ============================================================================
   2. REPORT A STUDENT (POST /api/v1/reports/students/:userId)
   ============================================================================ */
router.post(
  '/students/:userId',
  requireAuth,
  requireRole('student'),
  async (req: AuthenticatedRequest, res: Response) => {
    if (!req.user) {
      res.status(401).json({ ok: false, message: 'Authentication required.' });
      return;
    }

    const targetUserId = parsePositiveInt(req.params.userId);
    if (!targetUserId) {
      res.status(400).json({ ok: false, message: 'Invalid student user ID.' });
      return;
    }

    const reporterId = req.user.id;
    if (targetUserId === reporterId) {
      res.status(400).json({
        ok: false,
        message: 'You cannot report yourself.',
      });
      return;
    }

    const reasonCheck = buildValidatedReason(req.body?.reason, req.body?.details);
    if (!reasonCheck.ok) {
      res.status(400).json({ ok: false, message: reasonCheck.message });
      return;
    }

    const connection = await pool.getConnection();
    let inTx = false;

    try {
      const [userRows] = await connection.query<StudentTargetRow[]>(
        `SELECT id, full_name, role, is_active
         FROM users
         WHERE id = ?
         LIMIT 1`,
        [targetUserId]
      );
      const targetUser = userRows[0];

      if (!targetUser || !targetUser.is_active) {
        res.status(404).json({ ok: false, message: 'Target student not found.' });
        return;
      }

      if (targetUser.role !== 'student') {
        res.status(403).json({
          ok: false,
          message: 'Administrator accounts cannot be reported.',
        });
        return;
      }

      await connection.beginTransaction();
      inTx = true;

      // Serialize concurrent report submissions by the same reporter
      await connection.query<RowDataPacket[]>(
        'SELECT id FROM users WHERE id = ? FOR UPDATE',
        [reporterId]
      );

      const [dupRows] = await connection.query<RowDataPacket[]>(
        `SELECT id
         FROM reports
         WHERE reported_by = ?
           AND report_type = 'student'
           AND reported_user_id = ?
           AND status = 'Pending'
         LIMIT 1`,
        [reporterId, targetUserId]
      );

      if (dupRows.length > 0) {
        await connection.rollback();
        inTx = false;
        res.status(409).json({
          ok: false,
          message: 'You have already submitted a pending report for this student.',
        });
        return;
      }

      const [insertRes] = await connection.query<ResultSetHeader>(
        `INSERT INTO reports
         (report_type, resource_id, resource_title, reported_user_id, reported_by, reason, status)
         VALUES ('student', NULL, NULL, ?, ?, ?, 'Pending')`,
        [targetUserId, reporterId, reasonCheck.value]
      );

      await connection.commit();
      inTx = false;

      res.status(201).json({
        ok: true,
        message: 'Student report submitted for administrator review.',
        report: {
          id: insertRes.insertId,
          reportType: 'student',
          reportedUserId: targetUserId,
          status: 'Pending',
        },
      });
    } catch (err: unknown) {
      if (inTx) {
        await connection.rollback().catch(() => {});
      }
      if (isDuplicateKeyError(err)) {
        res.status(409).json({
          ok: false,
          message: 'You have already reported this student and the report is still pending review.',
        });
        return;
      }
      res.status(500).json({ ok: false, message: 'Failed to submit student report.' });
    } finally {
      connection.release();
    }
  }
);

export default router;
