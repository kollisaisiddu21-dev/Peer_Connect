import { Request, Response, NextFunction } from 'express';
import { RowDataPacket } from 'mysql2';
import pool from '../config/db.js';
import { verifyAuthToken } from '../utils/jwt.js';

export interface AuthenticatedUser {
  id: number;
  fullName: string;
  email: string;
  role: 'student' | 'admin';
  isSuperAdmin: boolean;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
}

interface UserRow extends RowDataPacket {
  id: number;
  full_name: string;
  email: string;
  role: 'student' | 'admin';
  is_super_admin: number;
  is_active: number;
}

/**
 * Extracts the JWT from either the HTTP-only `pp_token` cookie
 * or the `Authorization: Bearer <token>` header.
 */
function extractToken(req: Request): string | null {
  const cookieToken = req.cookies?.pp_token;
  if (typeof cookieToken === 'string' && cookieToken.length > 0) {
    return cookieToken;
  }

  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }

  return null;
}

/**
 * Protects routes that require an authenticated user (student or admin).
 */
export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const token = extractToken(req);
  if (!token) {
    res.status(401).json({ ok: false, message: 'Authentication required.' });
    return;
  }

  const payload = verifyAuthToken(token);
  if (!payload) {
    res.status(401).json({ ok: false, message: 'Invalid or expired session.' });
    return;
  }

  try {
    const [rows] = await pool.query<UserRow[]>(
      'SELECT id, full_name, email, role, is_super_admin, is_active FROM users WHERE id = ? LIMIT 1',
      [payload.userId]
    );

    const user = rows[0];
    if (!user || !user.is_active) {
      res.status(401).json({ ok: false, message: 'Account not found or inactive.' });
      return;
    }

    req.user = {
      id: user.id,
      fullName: user.full_name,
      email: user.email,
      role: user.role,
      isSuperAdmin: Boolean(user.is_super_admin),
    };

    next();
  } catch {
    res.status(500).json({ ok: false, message: 'Authentication check failed.' });
  }
}

/**
 * Optional authentication middleware: attaches req.user if a valid token is
 * present, otherwise continues as an unauthenticated guest without error.
 */
export async function optionalAuth(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
): Promise<void> {
  const token = extractToken(req);
  if (!token) {
    next();
    return;
  }

  const payload = verifyAuthToken(token);
  if (!payload) {
    next();
    return;
  }

  try {
    const [rows] = await pool.query<UserRow[]>(
      'SELECT id, full_name, email, role, is_super_admin, is_active FROM users WHERE id = ? LIMIT 1',
      [payload.userId]
    );
    const user = rows[0];
    if (user && user.is_active) {
      req.user = {
        id: user.id,
        fullName: user.full_name,
        email: user.email,
        role: user.role,
        isSuperAdmin: Boolean(user.is_super_admin),
      };
    }
  } catch {
    // Ignore DB errors in optional auth and continue as guest
  }

  next();
}

/**
 * Restricts access to users with one of the specified roles.
 */
export function requireRole(...roles: Array<'student' | 'admin'>) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user || !roles.includes(req.user.role)) {
      res.status(403).json({ ok: false, message: 'Forbidden: insufficient permissions.' });
      return;
    }
    next();
  };
}

/**
 * Restricts access strictly to the designated Super Admin account.
 */
export function requireSuperAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  if (!req.user || req.user.role !== 'admin' || !req.user.isSuperAdmin) {
    res.status(403).json({
      ok: false,
      message: 'Forbidden: Super Admin privileges are required.',
    });
    return;
  }
  next();
}
