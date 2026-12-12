import { rateLimit } from 'express-rate-limit';

/**
 * Rate limiter for POST /api/v1/auth/login.
 * Caps repeated failed login attempts per IP without penalizing legitimate
 * students who log in successfully behind shared campus networks.
 */
export const loginRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    ok: false,
    message: 'Too many login attempts. Please try again in 15 minutes.',
  },
});

/**
 * Rate limiter for POST /api/v1/auth/register.
 * Caps automated account creation while allowing normal campus registrations.
 */
export const registerRateLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    ok: false,
    message: 'Too many registration attempts. Please try again later.',
  },
});
