import { Router, Request, Response } from 'express';
import { RowDataPacket } from 'mysql2';
import pool from '../config/db.js';

const router = Router();

interface CountRow extends RowDataPacket {
  total: number;
}

/**
 * GET /api/v1/stats/public
 * Returns safe aggregate platform counts for the public landing page.
 * Never exposes personal student details or private resources.
 */
router.get('/public', async (_req: Request, res: Response) => {
  try {
    const [[studentsRow]] = await pool.query<CountRow[]>(
      "SELECT COUNT(*) AS total FROM users WHERE role = 'student' AND is_active = TRUE"
    );
    const [[resourcesRow]] = await pool.query<CountRow[]>(
      "SELECT COUNT(*) AS total FROM resources WHERE status = 'Published' AND visibility = 'Public'"
    );
    const [[skillsRow]] = await pool.query<CountRow[]>(
      `SELECT COUNT(DISTINCT ss.skill_id) AS total
       FROM student_skills ss
       JOIN users u ON u.id = ss.user_id
       WHERE u.role = 'student' AND u.is_active = TRUE`
    );
    const [[connectionsRow]] = await pool.query<CountRow[]>(
      "SELECT COUNT(*) AS total FROM connections WHERE status = 'accepted'"
    );
    const [[categoriesRow]] = await pool.query<CountRow[]>(
      'SELECT COUNT(*) AS total FROM categories WHERE is_active = TRUE'
    );

    res.status(200).json({
      ok: true,
      stats: {
        totalStudents: studentsRow.total,
        totalResources: resourcesRow.total,
        totalSkills: skillsRow.total,
        totalConnections: connectionsRow.total,
        totalCategories: categoriesRow.total,
      },
    });
  } catch {
    res.status(500).json({
      ok: false,
      message: 'Failed to load public platform statistics.',
    });
  }
});

export default router;
