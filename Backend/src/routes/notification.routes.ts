import { Router, Response } from 'express';
import { RowDataPacket } from 'mysql2';
import pool from '../config/db.js';
import { AuthenticatedRequest, requireAuth } from '../middleware/auth.middleware.js';

const router = Router();

interface NotificationRow extends RowDataPacket {
  id: number;
  user_id: number;
  text: string;
  type: string;
  is_read: number;
  link: string | null;
  created_at: Date;
}

function parsePositiveInt(value: string | string[] | undefined): number | null {
  const raw = Array.isArray(value) ? value[0] : value;
  const num = Number(raw);
  if (!Number.isInteger(num) || num <= 0) return null;
  return num;
}

/**
 * GET /api/v1/notifications
 * Returns notifications belonging to the authenticated user, newest first.
 */
router.get('/', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  if (!req.user) {
    res.status(401).json({ ok: false, message: 'Authentication required.' });
    return;
  }

  try {
    const [rows] = await pool.query<NotificationRow[]>(
      `SELECT id, text, type, is_read, link, created_at
       FROM notifications
       WHERE user_id = ?
       ORDER BY created_at DESC, id DESC`,
      [req.user.id]
    );

    const notifications = rows.map((n) => ({
      id: n.id,
      text: n.text,
      type: n.type,
      read: Boolean(n.is_read),
      link: n.link || 'dashboard.html',
      createdAt: n.created_at,
    }));

    res.status(200).json({
      ok: true,
      count: notifications.length,
      notifications,
    });
  } catch {
    res.status(500).json({ ok: false, message: 'Failed to load notifications.' });
  }
});

/**
 * PUT /api/v1/notifications/:notificationId/read
 * Marks a single notification owned by the authenticated user as read.
 */
router.put(
  '/:notificationId/read',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    if (!req.user) {
      res.status(401).json({ ok: false, message: 'Authentication required.' });
      return;
    }

    const notificationId = parsePositiveInt(req.params.notificationId);
    if (!notificationId) {
      res.status(400).json({ ok: false, message: 'Invalid notification ID.' });
      return;
    }

    try {
      const [rows] = await pool.query<NotificationRow[]>(
        'SELECT id, user_id FROM notifications WHERE id = ? LIMIT 1',
        [notificationId]
      );
      const notif = rows[0];
      if (!notif) {
        res.status(404).json({ ok: false, message: 'Notification not found.' });
        return;
      }

      if (notif.user_id !== req.user.id) {
        res.status(403).json({
          ok: false,
          message: 'Forbidden: you can only mark your own notifications as read.',
        });
        return;
      }

      await pool.query(
        'UPDATE notifications SET is_read = TRUE WHERE id = ? AND user_id = ?',
        [notificationId, req.user.id]
      );

      res.status(200).json({
        ok: true,
        message: 'Notification marked as read.',
      });
    } catch {
      res.status(500).json({ ok: false, message: 'Failed to update notification.' });
    }
  }
);

export default router;
