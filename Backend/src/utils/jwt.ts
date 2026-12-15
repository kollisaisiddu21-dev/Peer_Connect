import jwt, { SignOptions } from 'jsonwebtoken';

export interface AuthTokenPayload {
  userId: number;
  role: 'student' | 'admin';
}

export interface AvatarUploadTokenPayload {
  purpose: 'register-avatar';
  objectPath: string;
  email: string;
  usn: string;
}

function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error('JWT_SECRET is not configured in environment variables.');
  }
  return secret;
}

/**
 * Signs a JWT containing the user's ID and role.
 */
export function signAuthToken(
  payload: AuthTokenPayload,
  expiresIn: SignOptions['expiresIn'] = '7d'
): string {
  return jwt.sign(payload, getJwtSecret(), { expiresIn });
}

/**
 * Verifies a JWT and returns its decoded payload, or null if invalid/expired.
 */
export function verifyAuthToken(token: string): AuthTokenPayload | null {
  try {
    const decoded = jwt.verify(token, getJwtSecret()) as jwt.JwtPayload;
    if (
      typeof decoded.userId !== 'number' ||
      (decoded.role !== 'student' && decoded.role !== 'admin')
    ) {
      return null;
    }
    return {
      userId: decoded.userId,
      role: decoded.role,
    };
  } catch {
    return null;
  }
}

/**
 * Signs a short-lived token authorizing a registration avatar upload path for a specific email + USN.
 */
export function signAvatarUploadToken(
  payload: AvatarUploadTokenPayload,
  expiresIn: SignOptions['expiresIn'] = '10m'
): string {
  return jwt.sign(payload, getJwtSecret(), { expiresIn });
}

/**
 * Verifies a registration avatar upload token and returns its payload or null.
 */
export function verifyAvatarUploadToken(token: string): AvatarUploadTokenPayload | null {
  try {
    const decoded = jwt.verify(token, getJwtSecret()) as jwt.JwtPayload;
    if (
      decoded.purpose !== 'register-avatar' ||
      typeof decoded.objectPath !== 'string' ||
      typeof decoded.email !== 'string' ||
      typeof decoded.usn !== 'string'
    ) {
      return null;
    }
    return {
      purpose: 'register-avatar',
      objectPath: decoded.objectPath,
      email: decoded.email,
      usn: decoded.usn,
    };
  } catch {
    return null;
  }
}
