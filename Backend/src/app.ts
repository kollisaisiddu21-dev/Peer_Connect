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
import { InvalidFileTypeError } from './middleware/upload.middleware.js';

const app = express();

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

  res.status(500).json({ ok: false, message: 'Internal server error.' });
});

export default app;
