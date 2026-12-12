import { Router, Request, Response } from 'express';
import pool from '../config/db.js';

const router = Router();

/**
 * GET /api/v1/health
 * Confirms that the Express backend server is running.
 */
router.get('/health', (_req: Request, res: Response) => {
  res.status(200).json({
    ok: true,
    status: 'up',
    service: 'peer-portal-backend',
    environment: process.env.NODE_ENV || 'development',
    timestamp: new Date().toISOString(),
  });
});

/**
 * GET /api/v1/health/db
 * Tests connectivity to the configured MySQL database (`peer_portal`).
 */
router.get('/health/db', async (_req: Request, res: Response) => {
  try {
    const connection = await pool.getConnection();
    await connection.query('SELECT 1');
    connection.release();

    res.status(200).json({
      ok: true,
      database: 'connected',
      dbName: process.env.DB_NAME || 'peer_portal',
      timestamp: new Date().toISOString(),
    });
  } catch {
    // Return a safe error without exposing credentials, SQL details, or stack traces
    res.status(503).json({
      ok: false,
      database: 'disconnected',
      message: 'Unable to connect to the database.',
    });
  }
});

export default router;
