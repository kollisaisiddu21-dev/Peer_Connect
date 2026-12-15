import crypto from 'node:crypto';
import path from 'node:path';
import {
  createSignedReadUrl,
  deleteStorageObject,
  getObjectMetadata,
} from '../services/supabaseStorage.js';

export const MAX_AVATAR_BYTES = 5 * 1024 * 1024; // 5 MB

export const ALLOWED_AVATAR_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp']);

export const ALLOWED_AVATAR_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp']);

const AVATAR_EXT_MIME_MAP: Record<string, Set<string>> = {
  png: new Set(['image/png']),
  jpg: new Set(['image/jpeg']),
  jpeg: new Set(['image/jpeg']),
  webp: new Set(['image/webp']),
};

export const REGISTER_AVATAR_PATH_REGEX =
  /^avatars\/reg_[A-Z0-9]+_\d+_[a-f0-9]+\.(png|jpg|jpeg|webp)$/;

export function buildProfileAvatarPathRegex(userId: number): RegExp {
  return new RegExp(
    `^avatars\\/u_${userId}_\\d+_[a-f0-9]+\\.(png|jpg|jpeg|webp)$`
  );
}

export function isAvatarObjectPath(filePath: string | null | undefined): boolean {
  return Boolean(filePath && String(filePath).trim().startsWith('avatars/'));
}

export function getAvatarExtension(filename: string): string {
  return path.extname(filename || '').replace('.', '').toLowerCase();
}

/**
 * Converts a stored `student_profiles.avatar_path` into a cache-busted API URL,
 * or returns an empty string when no avatar is set (frontend falls back to initials).
 */
export function buildAvatarUrl(
  userId: number,
  avatarPath: string | null | undefined
): string {
  const clean = String(avatarPath ?? '').trim();
  if (!clean) return '';
  const version = crypto.createHash('sha1').update(clean).digest('hex').slice(0, 10);
  return `/api/v1/profiles/${userId}/avatar?v=${version}`;
}

export function validateAvatarUploadMeta(input: {
  fileName: unknown;
  fileSize: unknown;
  mimeType: unknown;
}):
  | { ok: true; safeBaseName: string; ext: string; mimeType: string; fileSize: number }
  | { ok: false; status: number; message: string } {
  const rawFileName = String(input.fileName ?? '').trim();
  const safeBaseName = path.basename(rawFileName);
  const fileSize = Number(input.fileSize);
  const mimeType = String(input.mimeType ?? '')
    .split(';')[0]
    .trim()
    .toLowerCase();

  if (
    !safeBaseName ||
    rawFileName.includes('..') ||
    rawFileName.includes('/') ||
    rawFileName.includes('\\')
  ) {
    return { ok: false, status: 400, message: 'Valid image fileName is required.' };
  }

  const ext = getAvatarExtension(safeBaseName);
  if (!ALLOWED_AVATAR_EXTENSIONS.has(ext)) {
    return {
      ok: false,
      status: 400,
      message: `Unsupported image format (.${ext || 'unknown'}). Allowed: PNG, JPG, JPEG, WebP.`,
    };
  }

  const allowedForExt = AVATAR_EXT_MIME_MAP[ext];
  if (!mimeType || !ALLOWED_AVATAR_MIMES.has(mimeType) || !allowedForExt?.has(mimeType)) {
    return {
      ok: false,
      status: 400,
      message: 'Unsupported image MIME type. Allowed: PNG, JPG, JPEG, WebP.',
    };
  }

  if (!Number.isFinite(fileSize) || fileSize <= 0) {
    return { ok: false, status: 400, message: 'Image file appears to be empty.' };
  }

  if (fileSize > MAX_AVATAR_BYTES) {
    return {
      ok: false,
      status: 413,
      message: 'Profile picture exceeds the maximum 5 MB size limit.',
    };
  }

  return { ok: true, safeBaseName, ext, mimeType, fileSize };
}

function matchesImageMagicBytes(bytes: Uint8Array, ext: string): boolean {
  if (bytes.length < 12) return false;

  if (ext === 'png') {
    return (
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    );
  }

  if (ext === 'jpg' || ext === 'jpeg') {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }

  if (ext === 'webp') {
    return (
      bytes[0] === 0x52 && // R
      bytes[1] === 0x49 && // I
      bytes[2] === 0x46 && // F
      bytes[3] === 0x46 && // F
      bytes[8] === 0x57 && // W
      bytes[9] === 0x45 && // E
      bytes[10] === 0x42 && // B
      bytes[11] === 0x50 // P
    );
  }

  return false;
}

/**
 * Verifies an uploaded avatar exists in private Supabase Storage, respects the 5 MB limit,
 * has an allowed image MIME type, and matches real PNG/JPEG/WebP magic bytes.
 * Cleans up invalid objects automatically.
 */
export async function verifyStoredAvatarObject(
  objectPath: string
): Promise<
  | { ok: true; size: number; ext: string }
  | { ok: false; status: number; message: string }
> {
  const ext = getAvatarExtension(objectPath);
  if (!ALLOWED_AVATAR_EXTENSIONS.has(ext)) {
    return {
      ok: false,
      status: 400,
      message: 'Invalid avatar image file extension.',
    };
  }

  const meta = await getObjectMetadata(objectPath);
  if (!meta.exists) {
    return {
      ok: false,
      status: 400,
      message: 'Uploaded profile picture was not found in storage. Please upload again.',
    };
  }

  if (meta.size === null || meta.size <= 0) {
    await deleteStorageObject(objectPath).catch(() => {});
    return {
      ok: false,
      status: 400,
      message: 'Uploaded profile picture is empty or invalid.',
    };
  }

  if (meta.size > MAX_AVATAR_BYTES) {
    await deleteStorageObject(objectPath).catch(() => {});
    return {
      ok: false,
      status: 413,
      message: 'Uploaded profile picture exceeds the maximum 5 MB size limit.',
    };
  }

  const storedMime = String(meta.contentType || '')
    .split(';')[0]
    .trim()
    .toLowerCase();
  const allowedForExt = AVATAR_EXT_MIME_MAP[ext];
  if (storedMime && (!ALLOWED_AVATAR_MIMES.has(storedMime) || !allowedForExt?.has(storedMime))) {
    await deleteStorageObject(objectPath).catch(() => {});
    return {
      ok: false,
      status: 400,
      message: 'Uploaded file content type is not a valid image format.',
    };
  }

  // Inspect file header magic bytes to prevent spoofed file extensions
  try {
    const signedReadUrl = await createSignedReadUrl(objectPath, { expiresInSeconds: 60 });
    const headerRes = await fetch(signedReadUrl, {
      method: 'GET',
      headers: { Range: 'bytes=0-15' },
    });
    if (!headerRes.ok) {
      return {
        ok: false,
        status: 400,
        message: 'Unable to verify uploaded profile picture.',
      };
    }
    const buf = new Uint8Array(await headerRes.arrayBuffer());
    if (!matchesImageMagicBytes(buf, ext)) {
      await deleteStorageObject(objectPath).catch(() => {});
      return {
        ok: false,
        status: 400,
        message: 'Uploaded file contents do not match a valid PNG, JPG, or WebP image.',
      };
    }
  } catch {
    return {
      ok: false,
      status: 500,
      message: 'Failed to validate uploaded profile picture.',
    };
  }

  return { ok: true, size: meta.size, ext };
}
