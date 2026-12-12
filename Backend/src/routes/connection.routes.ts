import { Router, Response } from 'express';
import { ResultSetHeader, RowDataPacket } from 'mysql2';
import pool from '../config/db.js';
import {
  AuthenticatedRequest,
  requireAuth,
  requireRole,
} from '../middleware/auth.middleware.js';
import { hydratePublicProfiles } from '../utils/peerHelper.js';

const router = Router();

interface ConnectionRow extends RowDataPacket {
  id: number;
  from_user_id: number;
  to_user_id: number;
  status: 'pending' | 'accepted';
  created_at: Date;
  updated_at: Date;
}

interface StudentRow extends RowDataPacket {
  id: number;
  full_name: string;
  usn: string;
  college: string;
  department: string;
  semester: number;
  academic_year: string;
  learning_goals: string | null;
  about: string | null;
  avatar_path: string | null;
}

function parsePositiveInt(value: string | string[] | undefined): number | null {
  const raw = Array.isArray(value) ? value[0] : value;
  const num = Number(raw);
  if (!Number.isInteger(num) || num <= 0) return null;
  return num;
}

/* ============================================================================
   1. VIEW ACCEPTED CONNECTIONS (GET /api/v1/connections)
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

    const userId = req.user.id;

    try {
      const [connRows] = await pool.query<ConnectionRow[]>(
        `SELECT id, from_user_id, to_user_id, status, created_at, updated_at
         FROM connections
         WHERE status = 'accepted' AND (from_user_id = ? OR to_user_id = ?)
         ORDER BY updated_at DESC`,
        [userId, userId]
      );

      if (connRows.length === 0) {
        res.status(200).json({ ok: true, count: 0, connections: [] });
        return;
      }

      const peerIds = connRows.map((c) =>
        c.from_user_id === userId ? c.to_user_id : c.from_user_id
      );
      const placeholders = peerIds.map(() => '?').join(',');

      const [studentRows] = await pool.query<StudentRow[]>(
        `SELECT u.id, u.full_name, sp.usn, sp.college, sp.department,
                sp.semester, sp.academic_year, sp.learning_goals, sp.about, sp.avatar_path
         FROM users u
         JOIN student_profiles sp ON sp.user_id = u.id
         WHERE u.id IN (${placeholders}) AND u.role = 'student' AND u.is_active = TRUE`,
        peerIds
      );

      const profiles = await hydratePublicProfiles(studentRows);
      const profileMap = new Map(profiles.map((p) => [p.id, p]));

      const connections = connRows
        .map((c) => {
          const peerId = c.from_user_id === userId ? c.to_user_id : c.from_user_id;
          const peer = profileMap.get(peerId);
          if (!peer) return null;
          return {
            connectionId: c.id,
            status: c.status,
            connectedAt: c.updated_at,
            peer,
          };
        })
        .filter(Boolean);

      res.status(200).json({
        ok: true,
        count: connections.length,
        connections,
      });
    } catch {
      res.status(500).json({ ok: false, message: 'Failed to load connections.' });
    }
  }
);

/* ============================================================================
   2. VIEW INCOMING PENDING REQUESTS (GET /api/v1/connections/requests)
   ============================================================================ */
router.get(
  '/requests',
  requireAuth,
  requireRole('student'),
  async (req: AuthenticatedRequest, res: Response) => {
    if (!req.user) {
      res.status(401).json({ ok: false, message: 'Authentication required.' });
      return;
    }

    const userId = req.user.id;

    try {
      const [reqRows] = await pool.query<ConnectionRow[]>(
        `SELECT id, from_user_id, to_user_id, status, created_at, updated_at
         FROM connections
         WHERE status = 'pending' AND to_user_id = ?
         ORDER BY created_at DESC`,
        [userId]
      );

      if (reqRows.length === 0) {
        res.status(200).json({ ok: true, count: 0, requests: [] });
        return;
      }

      const senderIds = reqRows.map((r) => r.from_user_id);
      const placeholders = senderIds.map(() => '?').join(',');

      const [studentRows] = await pool.query<StudentRow[]>(
        `SELECT u.id, u.full_name, sp.usn, sp.college, sp.department,
                sp.semester, sp.academic_year, sp.learning_goals, sp.about, sp.avatar_path
         FROM users u
         JOIN student_profiles sp ON sp.user_id = u.id
         WHERE u.id IN (${placeholders}) AND u.role = 'student' AND u.is_active = TRUE`,
        senderIds
      );

      const profiles = await hydratePublicProfiles(studentRows);
      const profileMap = new Map(profiles.map((p) => [p.id, p]));

      const requests = reqRows
        .map((r) => {
          const sender = profileMap.get(r.from_user_id);
          if (!sender) return null;
          return {
            connectionId: r.id,
            status: r.status,
            createdAt: r.created_at,
            sender,
          };
        })
        .filter(Boolean);

      res.status(200).json({
        ok: true,
        count: requests.length,
        requests,
      });
    } catch {
      res.status(500).json({ ok: false, message: 'Failed to load incoming connection requests.' });
    }
  }
);

/* ============================================================================
   3. SEND CONNECTION REQUEST (POST /api/v1/connections/:userId)
   ============================================================================ */
router.post(
  '/:userId',
  requireAuth,
  requireRole('student'),
  async (req: AuthenticatedRequest, res: Response) => {
    if (!req.user) {
      res.status(401).json({ ok: false, message: 'Authentication required.' });
      return;
    }

    const fromUserId = req.user.id;
    const toUserId = parsePositiveInt(req.params.userId);
    if (!toUserId) {
      res.status(400).json({ ok: false, message: 'Invalid target user ID.' });
      return;
    }

    if (fromUserId === toUserId) {
      res.status(400).json({
        ok: false,
        message: 'You cannot send a connection request to yourself.',
      });
      return;
    }

    const connection = await pool.getConnection();
    let inTx = false;
    try {
      await connection.beginTransaction();
      inTx = true;

      const [targetRows] = await connection.query<RowDataPacket[]>(
        `SELECT u.id, u.full_name
         FROM users u
         JOIN student_profiles sp ON sp.user_id = u.id
         WHERE u.id = ? AND u.role = 'student' AND u.is_active = TRUE
         LIMIT 1`,
        [toUserId]
      );
      const target = targetRows[0];
      if (!target) {
        await connection.rollback();
        inTx = false;
        res.status(404).json({ ok: false, message: 'Target student not found.' });
        return;
      }

      const [existingRows] = await connection.query<ConnectionRow[]>(
        `SELECT id, from_user_id, to_user_id, status
         FROM connections
         WHERE (from_user_id = ? AND to_user_id = ?)
            OR (from_user_id = ? AND to_user_id = ?)
         LIMIT 1`,
        [fromUserId, toUserId, toUserId, fromUserId]
      );

      const existing = existingRows[0];
      if (existing) {
        await connection.rollback();
        inTx = false;
        if (existing.status === 'accepted') {
          res.status(409).json({
            ok: false,
            message: 'You are already connected with this student.',
          });
          return;
        }
        if (existing.from_user_id === fromUserId) {
          res.status(409).json({
            ok: false,
            message: 'A pending connection request has already been sent.',
          });
          return;
        }
        res.status(409).json({
          ok: false,
          message:
            'This student has already sent you a pending connection request. Accept their request instead.',
          connectionId: existing.id,
        });
        return;
      }

      const [insertRes] = await connection.query<ResultSetHeader>(
        `INSERT INTO connections (from_user_id, to_user_id, status)
         VALUES (?, ?, 'pending')`,
        [fromUserId, toUserId]
      );

      await connection.query(
        `INSERT INTO notifications (user_id, text, type, link)
         VALUES (?, ?, 'connection', 'peer-connect.html')`,
        [toUserId, `${req.user.fullName} sent you a peer connection request.`]
      );

      await connection.query(
        `INSERT INTO activities (user_id, text, icon)
         VALUES (?, ?, 'fa-user-plus')`,
        [fromUserId, `Sent connection request to ${target.full_name}`]
      );

      await connection.commit();
      inTx = false;

      res.status(201).json({
        ok: true,
        message: 'Connection request sent.',
        connection: {
          id: insertRes.insertId,
          fromUserId,
          toUserId,
          status: 'pending',
        },
      });
    } catch (err: unknown) {
      if (inTx) {
        await connection.rollback().catch(() => {});
      }
      const code = (err as { code?: string })?.code;
      if (code === 'ER_DUP_ENTRY') {
        res.status(409).json({
          ok: false,
          message: 'A pending connection request already exists.',
        });
        return;
      }
      res.status(500).json({ ok: false, message: 'Failed to send connection request.' });
    } finally {
      connection.release();
    }
  }
);

/* ============================================================================
   4. ACCEPT REQUEST (PUT /api/v1/connections/:connectionId/accept)
   ============================================================================ */
router.put(
  '/:connectionId/accept',
  requireAuth,
  requireRole('student'),
  async (req: AuthenticatedRequest, res: Response) => {
    if (!req.user) {
      res.status(401).json({ ok: false, message: 'Authentication required.' });
      return;
    }

    const connectionId = parsePositiveInt(req.params.connectionId);
    if (!connectionId) {
      res.status(400).json({ ok: false, message: 'Invalid connection ID.' });
      return;
    }

    const connection = await pool.getConnection();
    let inTx = false;
    try {
      await connection.beginTransaction();
      inTx = true;

      // Conditional atomic transition: only the request that flips pending -> accepted
      // may insert notifications and activity records.
      const [updateRes] = await connection.query<ResultSetHeader>(
        "UPDATE connections SET status = 'accepted' WHERE id = ? AND to_user_id = ? AND status = 'pending'",
        [connectionId, req.user.id]
      );

      if (updateRes.affectedRows === 0) {
        const [rows] = await connection.query<ConnectionRow[]>(
          'SELECT id, from_user_id, to_user_id, status FROM connections WHERE id = ? LIMIT 1',
          [connectionId]
        );
        await connection.rollback();
        inTx = false;

        const record = rows[0];
        if (!record) {
          res.status(404).json({ ok: false, message: 'Connection request not found.' });
          return;
        }
        if (record.to_user_id !== req.user.id) {
          res.status(403).json({
            ok: false,
            message: 'Forbidden: only the recipient can accept this request.',
          });
          return;
        }
        res.status(409).json({
          ok: false,
          message: 'This connection request has already been accepted.',
        });
        return;
      }

      const [connRows] = await connection.query<ConnectionRow[]>(
        'SELECT id, from_user_id, to_user_id, status FROM connections WHERE id = ? LIMIT 1',
        [connectionId]
      );
      const record = connRows[0];

      const [senderRows] = await connection.query<RowDataPacket[]>(
        'SELECT full_name FROM users WHERE id = ? LIMIT 1',
        [record.from_user_id]
      );
      const senderName = senderRows[0]?.full_name || 'a peer';

      await connection.query(
        `INSERT INTO notifications (user_id, text, type, link)
         VALUES (?, ?, 'connection', ?)`,
        [
          record.from_user_id,
          `${req.user.fullName} accepted your peer connection request!`,
          `profile.html?id=${req.user.id}`,
        ]
      );

      await connection.query(
        `INSERT INTO activities (user_id, text, icon)
         VALUES (?, ?, 'fa-handshake'), (?, ?, 'fa-handshake')`,
        [
          req.user.id,
          `Connected with ${senderName}`,
          record.from_user_id,
          `Connected with ${req.user.fullName}`,
        ]
      );

      await connection.commit();
      inTx = false;

      res.status(200).json({
        ok: true,
        message: 'Connection request accepted.',
      });
    } catch {
      if (inTx) {
        await connection.rollback().catch(() => {});
      }
      res.status(500).json({ ok: false, message: 'Failed to accept connection request.' });
    } finally {
      connection.release();
    }
  }
);

/* ============================================================================
   5. REJECT REQUEST (PUT /api/v1/connections/:connectionId/reject)
   ============================================================================ */
router.put(
  '/:connectionId/reject',
  requireAuth,
  requireRole('student'),
  async (req: AuthenticatedRequest, res: Response) => {
    if (!req.user) {
      res.status(401).json({ ok: false, message: 'Authentication required.' });
      return;
    }

    const connectionId = parsePositiveInt(req.params.connectionId);
    if (!connectionId) {
      res.status(400).json({ ok: false, message: 'Invalid connection ID.' });
      return;
    }

    const connection = await pool.getConnection();
    let inTx = false;
    try {
      await connection.beginTransaction();
      inTx = true;

      const [rows] = await connection.query<ConnectionRow[]>(
        'SELECT id, from_user_id, to_user_id, status FROM connections WHERE id = ? LIMIT 1 FOR UPDATE',
        [connectionId]
      );
      const record = rows[0];
      if (!record) {
        await connection.rollback();
        inTx = false;
        res.status(404).json({ ok: false, message: 'Connection request not found.' });
        return;
      }

      if (record.to_user_id !== req.user.id) {
        await connection.rollback();
        inTx = false;
        res.status(403).json({
          ok: false,
          message: 'Forbidden: only the recipient can reject this request.',
        });
        return;
      }

      if (record.status !== 'pending') {
        await connection.rollback();
        inTx = false;
        res.status(409).json({
          ok: false,
          message: 'Only pending connection requests can be rejected.',
        });
        return;
      }

      const [deleteRes] = await connection.query<ResultSetHeader>(
        "DELETE FROM connections WHERE id = ? AND to_user_id = ? AND status = 'pending'",
        [connectionId, req.user.id]
      );

      if (deleteRes.affectedRows === 0) {
        await connection.rollback();
        inTx = false;
        res.status(409).json({
          ok: false,
          message: 'This connection request has already been processed.',
        });
        return;
      }

      await connection.query(
        `INSERT INTO notifications (user_id, text, type, link)
         VALUES (?, ?, 'connection', 'peer-connect.html')`,
        [
          record.from_user_id,
          `${req.user.fullName} declined your peer connection request.`,
        ]
      );

      await connection.commit();
      inTx = false;

      res.status(200).json({
        ok: true,
        message: 'Connection request rejected.',
      });
    } catch {
      if (inTx) {
        await connection.rollback().catch(() => {});
      }
      res.status(500).json({ ok: false, message: 'Failed to reject connection request.' });
    } finally {
      connection.release();
    }
  }
);

/* ============================================================================
   6. REMOVE ACCEPTED CONNECTION (DELETE /api/v1/connections/:connectionId)
   ============================================================================ */
router.delete(
  '/:connectionId',
  requireAuth,
  requireRole('student'),
  async (req: AuthenticatedRequest, res: Response) => {
    if (!req.user) {
      res.status(401).json({ ok: false, message: 'Authentication required.' });
      return;
    }

    const connectionId = parsePositiveInt(req.params.connectionId);
    if (!connectionId) {
      res.status(400).json({ ok: false, message: 'Invalid connection ID.' });
      return;
    }

    try {
      const [rows] = await pool.query<ConnectionRow[]>(
        'SELECT id, from_user_id, to_user_id, status FROM connections WHERE id = ? LIMIT 1',
        [connectionId]
      );
      const record = rows[0];
      if (!record) {
        res.status(404).json({ ok: false, message: 'Connection not found.' });
        return;
      }

      const isParticipant =
        record.from_user_id === req.user.id || record.to_user_id === req.user.id;
      if (!isParticipant) {
        res.status(403).json({
          ok: false,
          message: 'Forbidden: you are not part of this connection.',
        });
        return;
      }

      if (record.status !== 'accepted') {
        res.status(400).json({
          ok: false,
          message: 'Only accepted connections can be removed here.',
        });
        return;
      }

      await pool.query('DELETE FROM connections WHERE id = ?', [connectionId]);

      res.status(200).json({
        ok: true,
        message: 'Connection removed successfully.',
      });
    } catch {
      res.status(500).json({ ok: false, message: 'Failed to remove connection.' });
    }
  }
);

export default router;
