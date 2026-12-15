import crypto from 'node:crypto';
import { Router, Request, Response, CookieOptions } from 'express';
import bcrypt from 'bcrypt';
import { ResultSetHeader, RowDataPacket } from 'mysql2';
import pool from '../config/db.js';
import {
  signAuthToken,
  signAvatarUploadToken,
  verifyAvatarUploadToken,
} from '../utils/jwt.js';
import {
  buildAvatarUrl,
  MAX_AVATAR_BYTES,
  REGISTER_AVATAR_PATH_REGEX,
  validateAvatarUploadMeta,
  verifyStoredAvatarObject,
} from '../utils/avatarHelper.js';
import {
  createSignedUploadUrl,
  deleteStorageObject,
  isStorageConfigured,
} from '../services/supabaseStorage.js';
import { AuthenticatedRequest, requireAuth } from '../middleware/auth.middleware.js';
import {
  loginRateLimiter,
  registerRateLimiter,
} from '../middleware/rateLimit.middleware.js';

const router = Router();

const USN_REGEX = /^[0-9]{2}[A-Z]{2}[0-9]{2}[A-Z]{3}[0-9]{3}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const BCRYPT_ROUNDS = 10;
const AUTH_COOKIE_NAME = 'pp_token';

function getAuthCookieOptions(): CookieOptions {
  const isProduction = process.env.NODE_ENV === 'production';
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProduction,
    path: '/',
  };
}

interface UserProfileRow extends RowDataPacket {
  id: number;
  full_name: string;
  email: string;
  password_hash: string;
  role: 'student' | 'admin';
  is_super_admin: number;
  is_active: number;
  created_at: Date;
  usn: string | null;
  college: string | null;
  department: string | null;
  semester: number | null;
  academic_year: string | null;
  learning_goals: string | null;
  about: string | null;
  avatar_path: string | null;
}

interface SkillRow extends RowDataPacket {
  name: string;
  category: 'language' | 'technical';
}

interface InterestRow extends RowDataPacket {
  name: string;
}

function normalizeTagList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of value) {
    const trimmed = String(item ?? '').trim();
    const key = trimmed.toLowerCase();
    if (trimmed && !seen.has(key)) {
      seen.add(key);
      result.push(trimmed);
    }
  }
  return result;
}

/**
 * Fetches a sanitized user + student profile + skills/interests object
 * without ever exposing `password_hash`.
 */
async function buildSafeUserResponse(userId: number) {
  const [userRows] = await pool.query<UserProfileRow[]>(
    `SELECT u.id, u.full_name, u.email, u.role, u.is_super_admin, u.created_at,
            sp.usn, sp.college, sp.department, sp.semester,
            sp.academic_year, sp.learning_goals, sp.about, sp.avatar_path
     FROM users u
     LEFT JOIN student_profiles sp ON sp.user_id = u.id
     WHERE u.id = ?
     LIMIT 1`,
    [userId]
  );

  const row = userRows[0];
  if (!row) return null;

  if (row.role === 'admin') {
    return {
      id: row.id,
      fullName: row.full_name,
      email: row.email,
      role: row.role,
      isSuperAdmin: Boolean(row.is_super_admin),
      createdAt: row.created_at,
    };
  }

  const [skillRows] = await pool.query<SkillRow[]>(
    `SELECT s.name, s.category
     FROM student_skills ss
     JOIN skills s ON s.id = ss.skill_id
     WHERE ss.user_id = ?
     ORDER BY s.name ASC`,
    [userId]
  );

  const [interestRows] = await pool.query<InterestRow[]>(
    `SELECT i.name
     FROM student_interests si
     JOIN interests i ON i.id = si.interest_id
     WHERE si.user_id = ?
     ORDER BY i.name ASC`,
    [userId]
  );

  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    role: row.role,
    usn: row.usn,
    college: row.college,
    department: row.department,
    semester: row.semester ? String(row.semester) : '',
    academicYear: row.academic_year,
    programmingLanguages: skillRows
      .filter((s) => s.category === 'language')
      .map((s) => s.name),
    technicalSkills: skillRows
      .filter((s) => s.category === 'technical')
      .map((s) => s.name),
    interests: interestRows.map((i) => i.name),
    learningGoals: row.learning_goals || '',
    about: row.about || '',
    avatar: buildAvatarUrl(row.id, row.avatar_path),
    createdAt: row.created_at,
  };
}

function validateRegistrationFields(body: Record<string, unknown>) {
  const fullName = String(body.fullName ?? '').trim();
  const usn = String(body.usn ?? '').trim().toUpperCase();
  const email = String(body.email ?? '').trim().toLowerCase();
  const password = String(body.password ?? '');
  const college = String(body.college ?? '').trim();
  const department = String(body.department ?? '').trim().toUpperCase();
  const semester = Number(body.semester);
  const academicYear = String(body.academicYear ?? '').trim();
  const programmingLanguages = normalizeTagList(body.programmingLanguages);
  const technicalSkills = normalizeTagList(body.technicalSkills);
  const interests = normalizeTagList(body.interests);
  const learningGoals = String(body.learningGoals ?? '').trim();
  const about = String(body.about ?? '').trim();

  if (fullName.length < 3) {
    return { ok: false as const, message: 'Full name must be at least 3 characters.' };
  }
  if (!USN_REGEX.test(usn)) {
    return { ok: false as const, message: 'Invalid USN format (e.g., 01FE25BCS402).' };
  }
  if (!EMAIL_REGEX.test(email)) {
    return { ok: false as const, message: 'Please enter a valid email address.' };
  }
  if (password.length < 6) {
    return { ok: false as const, message: 'Password must be at least 6 characters.' };
  }
  if (!college || !department || !academicYear || !Number.isInteger(semester) || semester < 1 || semester > 8) {
    return {
      ok: false as const,
      message: 'Complete academic details (college, department, semester 1-8, academicYear) are required.',
    };
  }
  if (programmingLanguages.length === 0 || technicalSkills.length === 0 || interests.length === 0) {
    return {
      ok: false as const,
      message: 'Select at least one programming language, technical skill, and interest.',
    };
  }

  return {
    ok: true as const,
    data: {
      fullName,
      usn,
      email,
      password,
      college,
      department,
      semester,
      academicYear,
      programmingLanguages,
      technicalSkills,
      interests,
      learningGoals,
      about,
    },
  };
}

/**
 * POST /api/v1/auth/register/avatar-upload-url
 * Validates registration fields + avatar metadata and issues a single-use signed upload URL.
 */
router.post(
  '/register/avatar-upload-url',
  registerRateLimiter,
  async (req: Request, res: Response) => {
    const regCheck = validateRegistrationFields((req.body || {}) as Record<string, unknown>);
    if (!regCheck.ok) {
      res.status(400).json({ ok: false, message: regCheck.message });
      return;
    }

    const avatarCheck = validateAvatarUploadMeta({
      fileName: req.body?.fileName,
      fileSize: req.body?.fileSize,
      mimeType: req.body?.mimeType,
    });
    if (!avatarCheck.ok) {
      res.status(avatarCheck.status).json({ ok: false, message: avatarCheck.message });
      return;
    }

    if (!isStorageConfigured()) {
      res.status(503).json({
        ok: false,
        message: 'Cloud storage is not configured on the server for profile pictures.',
      });
      return;
    }

    const { email, usn } = regCheck.data;

    try {
      const [existingEmails] = await pool.query<RowDataPacket[]>(
        'SELECT id FROM users WHERE email = ? LIMIT 1',
        [email]
      );
      if (existingEmails.length > 0) {
        res.status(409).json({ ok: false, message: 'An account with this email already exists.' });
        return;
      }

      const [existingUsns] = await pool.query<RowDataPacket[]>(
        'SELECT user_id FROM student_profiles WHERE usn = ? LIMIT 1',
        [usn]
      );
      if (existingUsns.length > 0) {
        res.status(409).json({ ok: false, message: 'An account with this USN is already registered.' });
        return;
      }

      const uniqueId = `${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;
      const objectPath = `avatars/reg_${usn}_${uniqueId}.${avatarCheck.ext}`;
      const signed = await createSignedUploadUrl(objectPath);
      const avatarUploadToken = signAvatarUploadToken({
        purpose: 'register-avatar',
        objectPath: signed.path,
        email,
        usn,
      });

      res.status(200).json({
        ok: true,
        upload: {
          signedUrl: signed.signedUrl,
          token: signed.token,
          objectPath: signed.path,
          avatarUploadToken,
          maxFileBytes: MAX_AVATAR_BYTES,
        },
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to authorize profile picture upload.';
      res.status(500).json({ ok: false, message });
    }
  }
);

/**
 * POST /api/v1/auth/register
 * Registers a new student account. Always assigns role = 'student'.
 */
router.post('/register', registerRateLimiter, async (req: Request, res: Response) => {
  const regCheck = validateRegistrationFields((req.body || {}) as Record<string, unknown>);
  if (!regCheck.ok) {
    res.status(400).json({ ok: false, message: regCheck.message });
    return;
  }

  const {
    fullName,
    usn,
    email,
    password,
    college,
    department,
    semester,
    academicYear,
    programmingLanguages,
    technicalSkills,
    interests,
    learningGoals,
    about,
  } = regCheck.data;

  const rawAvatarPath = String(req.body?.avatarObjectPath ?? '').trim().replace(/^\/+/, '');
  const rawAvatarToken = String(req.body?.avatarUploadToken ?? '').trim();
  let verifiedAvatarPath: string | null = null;

  if (rawAvatarPath || rawAvatarToken) {
    if (!rawAvatarPath || !rawAvatarToken) {
      res.status(400).json({
        ok: false,
        message: 'Both avatarObjectPath and avatarUploadToken are required when registering with a profile picture.',
      });
      return;
    }

    if (!REGISTER_AVATAR_PATH_REGEX.test(rawAvatarPath)) {
      res.status(400).json({ ok: false, message: 'Invalid profile picture storage path.' });
      return;
    }

    const tokenPayload = verifyAvatarUploadToken(rawAvatarToken);
    if (
      !tokenPayload ||
      tokenPayload.objectPath !== rawAvatarPath ||
      tokenPayload.email !== email ||
      tokenPayload.usn !== usn
    ) {
      res.status(403).json({
        ok: false,
        message: 'Profile picture upload authorization is invalid or expired. Please try again.',
      });
      return;
    }

    if (!isStorageConfigured()) {
      res.status(503).json({
        ok: false,
        message: 'Cloud storage is not configured on the server for profile pictures.',
      });
      return;
    }

    const avatarVerify = await verifyStoredAvatarObject(rawAvatarPath);
    if (!avatarVerify.ok) {
      res.status(avatarVerify.status).json({ ok: false, message: avatarVerify.message });
      return;
    }

    verifiedAvatarPath = rawAvatarPath;
  }

  const connection = await pool.getConnection();
  try {
    const [existingEmails] = await connection.query<RowDataPacket[]>(
      'SELECT id FROM users WHERE email = ? LIMIT 1',
      [email]
    );
    if (existingEmails.length > 0) {
      if (verifiedAvatarPath) {
        await deleteStorageObject(verifiedAvatarPath).catch(() => {});
      }
      res.status(409).json({ ok: false, message: 'An account with this email already exists.' });
      return;
    }

    const [existingUsns] = await connection.query<RowDataPacket[]>(
      'SELECT user_id FROM student_profiles WHERE usn = ? LIMIT 1',
      [usn]
    );
    if (existingUsns.length > 0) {
      if (verifiedAvatarPath) {
        await deleteStorageObject(verifiedAvatarPath).catch(() => {});
      }
      res.status(409).json({ ok: false, message: 'An account with this USN is already registered.' });
      return;
    }

    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

    await connection.beginTransaction();

    // Always force role = 'student' on public registration
    const [userResult] = await connection.query<ResultSetHeader>(
      `INSERT INTO users (full_name, email, password_hash, role)
       VALUES (?, ?, ?, 'student')`,
      [fullName, email, passwordHash]
    );
    const userId = userResult.insertId;

    await connection.query(
      `INSERT INTO student_profiles
       (user_id, usn, college, department, semester, academic_year, learning_goals, about, avatar_path)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [userId, usn, college, department, semester, academicYear, learningGoals, about, verifiedAvatarPath]
    );

    const skillEntries: Array<{ name: string; category: 'language' | 'technical' }> = [
      ...programmingLanguages.map((name) => ({ name, category: 'language' as const })),
      ...technicalSkills.map((name) => ({ name, category: 'technical' as const })),
    ];

    for (const skill of skillEntries) {
      await connection.query(
        'INSERT IGNORE INTO skills (name, category) VALUES (?, ?)',
        [skill.name, skill.category]
      );
      const [skillRows] = await connection.query<RowDataPacket[]>(
        'SELECT id FROM skills WHERE name = ? AND category = ? LIMIT 1',
        [skill.name, skill.category]
      );
      if (skillRows[0]) {
        await connection.query(
          'INSERT IGNORE INTO student_skills (user_id, skill_id) VALUES (?, ?)',
          [userId, skillRows[0].id]
        );
      }
    }

    for (const interestName of interests) {
      await connection.query(
        'INSERT IGNORE INTO interests (name) VALUES (?)',
        [interestName]
      );
      const [intRows] = await connection.query<RowDataPacket[]>(
        'SELECT id FROM interests WHERE name = ? LIMIT 1',
        [interestName]
      );
      if (intRows[0]) {
        await connection.query(
          'INSERT IGNORE INTO student_interests (user_id, interest_id) VALUES (?, ?)',
          [userId, intRows[0].id]
        );
      }
    }

    await connection.query(
      `INSERT INTO activities (user_id, text, icon)
       VALUES (?, 'Created Peer Portal student profile', 'fa-user-check')`,
      [userId]
    );

    await connection.commit();

    const safeUser = await buildSafeUserResponse(userId);
    res.status(201).json({
      ok: true,
      message: 'Student registration successful.',
      user: safeUser,
    });
  } catch (err) {
    await connection.rollback().catch(() => {});
    if (verifiedAvatarPath) {
      await deleteStorageObject(verifiedAvatarPath).catch(() => {});
    }
    const message = err instanceof Error ? err.message : 'Registration failed.';
    console.error('Register error:', message);
    res.status(500).json({ ok: false, message: 'Registration failed. Please try again.' });
  } finally {
    connection.release();
  }
});

/**
 * POST /api/v1/auth/login
 * Authenticates a student (by Email or USN) or admin (by Email).
 */
router.post('/login', loginRateLimiter, async (req: Request, res: Response) => {
  const identifier = String(req.body.identifier ?? '').trim();
  const password = String(req.body.password ?? '');
  const rememberMe = req.body.rememberMe !== false;

  if (!identifier || !password) {
    res.status(400).json({ ok: false, message: 'Email/USN and password are required.' });
    return;
  }

  try {
    const [rows] = await pool.query<UserProfileRow[]>(
      `SELECT u.id, u.full_name, u.email, u.password_hash, u.role, u.is_active
       FROM users u
       LEFT JOIN student_profiles sp ON sp.user_id = u.id
       WHERE LOWER(u.email) = LOWER(?) OR UPPER(sp.usn) = UPPER(?)
       LIMIT 1`,
      [identifier, identifier]
    );

    const userRow = rows[0];
    if (!userRow || !userRow.is_active) {
      res.status(401).json({ ok: false, message: 'Invalid Email/USN or password.' });
      return;
    }

    const passwordMatches = await bcrypt.compare(password, userRow.password_hash);
    if (!passwordMatches) {
      res.status(401).json({ ok: false, message: 'Invalid Email/USN or password.' });
      return;
    }

    const expiresIn = rememberMe ? '7d' : '1d';
    const token = signAuthToken(
      { userId: userRow.id, role: userRow.role },
      expiresIn
    );

    res.cookie(AUTH_COOKIE_NAME, token, {
      ...getAuthCookieOptions(),
      ...(rememberMe ? { maxAge: 7 * 24 * 60 * 60 * 1000 } : {}),
    });

    const safeUser = await buildSafeUserResponse(userRow.id);
    res.status(200).json({
      ok: true,
      message: 'Login successful.',
      user: safeUser,
      token,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Login failed.';
    console.error('Login error:', message);
    res.status(500).json({ ok: false, message: 'Login failed. Please try again.' });
  }
});

/**
 * POST /api/v1/auth/logout
 * Clears the authentication cookie.
 */
router.post('/logout', (_req: Request, res: Response) => {
  res.clearCookie(AUTH_COOKIE_NAME, getAuthCookieOptions());
  res.status(200).json({ ok: true, message: 'Logged out successfully.' });
});

/**
 * GET /api/v1/auth/me
 * Protected endpoint returning the currently authenticated user's profile.
 */
router.get('/me', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  if (!req.user) {
    res.status(401).json({ ok: false, message: 'Authentication required.' });
    return;
  }

  try {
    const safeUser = await buildSafeUserResponse(req.user.id);
    if (!safeUser) {
      res.status(404).json({ ok: false, message: 'User not found.' });
      return;
    }
    res.status(200).json({ ok: true, user: safeUser });
  } catch {
    res.status(500).json({ ok: false, message: 'Failed to load current user.' });
  }
});

export default router;
