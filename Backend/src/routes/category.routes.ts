import { Router, Request, Response } from 'express';
import { RowDataPacket } from 'mysql2';
import pool from '../config/db.js';

const router = Router();

interface CategoryRow extends RowDataPacket {
  id: number;
  name: string;
  icon: string | null;
  description: string | null;
  is_active: number;
  created_at: Date;
}

/**
 * GET /api/v1/categories
 * Public/student endpoint returning active resource categories.
 */
router.get('/', async (_req: Request, res: Response) => {
  try {
    const [rows] = await pool.query<CategoryRow[]>(
      `SELECT id, name, icon, description, is_active, created_at
       FROM categories
       WHERE is_active = TRUE
       ORDER BY id ASC`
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

export default router;
