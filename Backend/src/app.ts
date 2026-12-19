import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import multer from 'multer';
import healthRoutes from './routes/health.routes.js';
import authRoutes from './routes/auth.routes.js';
import profileRoutes from './routes/profile.routes.js';
import resourceRoutes from './routes/resource.routes.js';
import bookmarkRoutes from './routes/bookmark.routes.js';
import peerRoutes from './routes/peer.routes.js';
import connectionRoutes from './routes/connection.routes.js';
import notificationRoutes from './routes/notification.routes.js';
import categoryRoutes from './routes/category.routes.js';
import adminRoutes from './routes/admin.routes.js';
import statsRoutes from './routes/stats.routes.js';
import reportRoutes from './routes/report.routes.js';
import { InvalidFileTypeError } from './middleware/upload.middleware.js';

const app = express();

// Trust a single reverse proxy hop (e.g. Vercel) in production; ignore arbitrary X-Forwarded-For locally
app.set('trust proxy', process.env.VERCEL || process.env.NODE_ENV === 'production' ? 1 : false);

// Security headers (allow cross-origin resource loading in local dev)
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
);

// CORS configuration: allow configured CLIENT_ORIGIN plus localhost/127.0.0.1:5500 in dev
const configuredOrigins = (process.env.CLIENT_ORIGIN || 'http://localhost:5500')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

const allowedOrigins = new Set<string>([
  ...configuredOrigins,
  ...(process.env.NODE_ENV !== 'production'
    ? ['http://localhost:5500', 'http://127.0.0.1:5500']
    : []),
]);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.has(origin)) {
        callback(null, true);
        return;
      }
      callback(new Error('Not allowed by CORS'));
    },
    credentials: true,
  })
);

// Parse incoming JSON request bodies and cookies
app.use(express.json());
app.use(cookieParser());

// Production-only strict Origin validation for state-changing requests (CSRF defense)
const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function extractRequestOrigin(req: Request): string | null {
  const rawOrigin = req.headers.origin;
  if (typeof rawOrigin === 'string' && rawOrigin.trim()) {
    try {
      return new URL(rawOrigin.trim()).origin;
    } catch {
      return null;
    }
  }

  const rawReferer = req.headers.referer;
  if (typeof rawReferer === 'string' && rawReferer.trim()) {
    try {
      return new URL(rawReferer.trim()).origin;
    } catch {
      return null;
    }
  }

  return null;
}

app.use((req: Request, res: Response, next: NextFunction) => {
  if (process.env.NODE_ENV !== 'production') {
    next();
    return;
  }

  if (req.method === 'OPTIONS' || !STATE_CHANGING_METHODS.has(req.method)) {
    next();
    return;
  }

  const requestOrigin = extractRequestOrigin(req);
  if (!requestOrigin || !allowedOrigins.has(requestOrigin)) {
    res.status(403).json({
      ok: false,
      message: 'Forbidden: invalid or untrusted request origin.',
    });
    return;
  }

  next();
});

// Register API routes
app.use('/api/v1', healthRoutes);
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/profiles', profileRoutes);
app.use('/api/v1/resources', resourceRoutes);
app.use('/api/v1/bookmarks', bookmarkRoutes);
app.use('/api/v1/peers', peerRoutes);
app.use('/api/v1/connections', connectionRoutes);
app.use('/api/v1/notifications', notificationRoutes);
app.use('/api/v1/categories', categoryRoutes);
app.use('/api/v1/admin', adminRoutes);
app.use('/api/v1/stats', statsRoutes);
app.use('/api/v1/reports', reportRoutes);

// Centralized error handler (handles Multer upload errors cleanly)
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      res.status(413).json({
        ok: false,
        message: 'File exceeds the maximum 10 MB upload limit.',
      });
      return;
    }
    res.status(400).json({ ok: false, message: err.message });
    return;
  }

  if (err instanceof InvalidFileTypeError) {
    res.status(400).json({ ok: false, message: err.message });
    return;
  }

  if (err instanceof Error && err.message === 'Not allowed by CORS') {
    res.status(403).json({ ok: false, message: 'Forbidden: origin not allowed by CORS.' });
    return;
  }

  res.status(500).json({ ok: false, message: 'Internal server error.' });
});

export default app;
