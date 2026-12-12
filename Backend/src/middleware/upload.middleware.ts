import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import multer from 'multer';

export const RESOURCE_UPLOAD_DIR = path.resolve(process.cwd(), 'uploads', 'resources');
export const MAX_RESOURCE_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

export const ALLOWED_RESOURCE_EXTENSIONS = new Set([
  'pdf',
  'doc',
  'docx',
  'ppt',
  'pptx',
]);

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/octet-stream', // fallback used by some HTTP clients when extension is valid
]);

// Ensure the local upload directory exists
fs.mkdirSync(RESOURCE_UPLOAD_DIR, { recursive: true });

export function getFileExtension(filename: string): string {
  const ext = path.extname(filename || '').replace('.', '').toLowerCase();
  return ext;
}

export class InvalidFileTypeError extends Error {
  statusCode = 400;
  constructor(message: string) {
    super(message);
    this.name = 'InvalidFileTypeError';
  }
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    fs.mkdirSync(RESOURCE_UPLOAD_DIR, { recursive: true });
    cb(null, RESOURCE_UPLOAD_DIR);
  },
  filename: (_req, file, cb) => {
    const ext = getFileExtension(file.originalname);
    const uniqueId = `${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;
    cb(null, `res_${uniqueId}.${ext}`);
  },
});

export const uploadResourceFile = multer({
  storage,
  limits: {
    fileSize: MAX_RESOURCE_FILE_BYTES,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    const ext = getFileExtension(file.originalname);
    if (!ALLOWED_RESOURCE_EXTENSIONS.has(ext)) {
      cb(
        new InvalidFileTypeError(
          `Unsupported file format (.${ext || 'unknown'}). Allowed: PDF, DOC, DOCX, PPT, PPTX.`
        )
      );
      return;
    }

    if (file.mimetype && !ALLOWED_MIME_TYPES.has(file.mimetype.toLowerCase())) {
      cb(
        new InvalidFileTypeError(
          'Unsupported file MIME type. Allowed: PDF, DOC, DOCX, PPT, PPTX.'
        )
      );
      return;
    }

    cb(null, true);
  },
});
