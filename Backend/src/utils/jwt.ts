import jwt, { SignOptions } from 'jsonwebtoken';

export interface AuthTokenPayload {
  userId: number;
  role: 'student' | 'admin';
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
