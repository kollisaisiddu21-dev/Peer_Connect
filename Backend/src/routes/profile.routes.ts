import crypto from 'node:crypto';
import { Router, Request, Response } from 'express';
import { ResultSetHeader, RowDataPacket } from 'mysql2';
import pool from '../config/db.js';
import {
  AuthenticatedRequest,
  requireAuth,
  requireRole,
} from '../middleware/auth.middleware.js';
import {
  buildAvatarUrl,
  buildProfileAvatarPathRegex,
  isAvatarObjectPath,
  MAX_AVATAR_BYTES,
  validateAvatarUploadMeta,
  verifyStoredAvatarObject,
} from '../utils/avatarHelper.js';
import {
  createSignedReadUrl,
  createSignedUploadUrl,
  deleteStorageObject,
  isStorageConfigured,
} from '../services/supabaseStorage.js';

const router = Router();

interface ProfileRow extends RowDataPacket {
  id: number;
  full_name: string;
  email: string;
  role: 'student' | 'admin';
  created_at: Date;
  usn: string;
  college: string;
  department: string;
  semester: number;
  academic_year: string;
  learning_goals: string | null;
  about: string | null;
  avatar_path: string | null;
}

interface SkillRow extends RowDataPacket {
  id: number;
  name: string;
  category: 'language' | 'technical';
}

interface InterestRow extends RowDataPacket {
  id: number;
  name: string;
}

interface ProjectRow extends RowDataPacket {
  id: number;
  user_id: number;
  title: string;
  description: string;
  tech_stack: string | null;
  created_at: Date;
}

function parsePositiveInt(value: string | string[] | undefined): number | null {
  const raw = Array.isArray(value) ? value[0] : value;
  const num = Number(raw);
  if (!Number.isInteger(num) || num <= 0) return null;
  return num;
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
 * Loads a student's full profile (without password_hash).
 */
async function getCompleteStudentProfile(userId: number) {
  const [rows] = await pool.query<ProfileRow[]>(
    `SELECT u.id, u.full_name, u.email, u.role, u.created_at,
            sp.usn, sp.college, sp.department, sp.semester,
            sp.academic_year, sp.learning_goals, sp.about, sp.avatar_path
     FROM users u
     JOIN student_profiles sp ON sp.user_id = u.id
     WHERE u.id = ? AND u.role = 'student' AND u.is_active = TRUE
     LIMIT 1`,
    [userId]
  );

  const row = rows[0];
  if (!row) return null;

  const [skillRows] = await pool.query<SkillRow[]>(
    `SELECT s.id, s.name, s.category
     FROM student_skills ss
     JOIN skills s ON s.id = ss.skill_id
     WHERE ss.user_id = ?
     ORDER BY s.name ASC`,
    [userId]
  );

  const [interestRows] = await pool.query<InterestRow[]>(
    `SELECT i.id, i.name
     FROM student_interests si
     JOIN interests i ON i.id = si.interest_id
     WHERE si.user_id = ?
     ORDER BY i.name ASC`,
    [userId]
  );

  const [projectRows] = await pool.query<ProjectRow[]>(
    `SELECT id, user_id, title, description, tech_stack, created_at
     FROM student_projects
     WHERE user_id = ?
     ORDER BY created_at DESC, id DESC`,
    [userId]
  );

  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    usn: row.usn,
    college: row.college,
    department: row.department,
    semester: String(row.semester),
    academicYear: row.academic_year,
    learningGoals: row.learning_goals || '',
    about: row.about || '',
    avatar: buildAvatarUrl(row.id, row.avatar_path),
    programmingLanguages: skillRows
      .filter((s) => s.category === 'language')
      .map((s) => s.name),
    technicalSkills: skillRows
      .filter((s) => s.category === 'technical')
      .map((s) => s.name),
    skills: skillRows.map((s) => ({
      id: s.id,
      name: s.name,
      category: s.category,
    })),
    interests: interestRows.map((i) => i.name),
    interestItems: interestRows.map((i) => ({
      id: i.id,
      name: i.name,
    })),
    projects: projectRows.map((p) => ({
      id: p.id,
      title: p.title,
      description: p.description,
      tech: p.tech_stack || '',
      techStack: p.tech_stack || '',
      createdAt: p.created_at,
    })),
    joinedAt: row.created_at,
  };
}

/**
 * Finds or creates a skill case-insensitively and returns its ID.
 */
async function findOrCreateSkill(
  conn: { query: typeof pool.query },
  name: string,
  category: 'language' | 'technical'
): Promise<{ id: number; name: string; category: 'language' | 'technical' }> {
  const [existing] = await conn.query<SkillRow[]>(
    'SELECT id, name, category FROM skills WHERE LOWER(name) = LOWER(?) AND category = ? LIMIT 1',
    [name, category]
  );
  if (existing[0]) {
    return existing[0];
  }

  const [inserted] = await conn.query<ResultSetHeader>(
    'INSERT INTO skills (name, category) VALUES (?, ?)',
    [name, category]
  );
  return { id: inserted.insertId, name, category };
}

/**
 * Finds or creates an interest case-insensitively and returns its ID.
 */
async function findOrCreateInterest(
  conn: { query: typeof pool.query },
  name: string
): Promise<{ id: number; name: string }> {
  const [existing] = await conn.query<InterestRow[]>(
    'SELECT id, name FROM interests WHERE LOWER(name) = LOWER(?) LIMIT 1',
    [name]
  );
  if (existing[0]) {
    return existing[0];
  }

  const [inserted] = await conn.query<ResultSetHeader>(
    'INSERT INTO interests (name) VALUES (?)',
    [name]
  );
  return { id: inserted.insertId, name };
}

/* ============================================================================
   1. PROFILE ENDPOINTS
   ============================================================================ */

/**
 * GET /api/v1/profiles/me
 * Returns the authenticated student's complete profile.
 */
router.get('/me', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  if (!req.user) {
    res.status(401).json({ ok: false, message: 'Authentication required.' });
    return;
  }

  try {
    const profile = await getCompleteStudentProfile(req.user.id);
    if (!profile) {
      res.status(404).json({ ok: false, message: 'Student profile not found.' });
      return;
    }

    res.status(200).json({ ok: true, profile });
  } catch {
    res.status(500).json({ ok: false, message: 'Failed to load profile.' });
  }
});

/**
 * PUT /api/v1/profiles/me
 * Updates the authenticated student's editable profile information.
 * User ID is strictly derived from the authenticated token.
 */
router.put(
  '/me',
  requireAuth,
  requireRole('student'),
  async (req: AuthenticatedRequest, res: Response) => {
    if (!req.user) {
      res.status(401).json({ ok: false, message: 'Authentication required.' });
      return;
    }

    const userId = req.user.id;
    const fullName = String(req.body.fullName ?? '').trim();
    const college = String(req.body.college ?? '').trim();
    const department = String(req.body.department ?? '').trim().toUpperCase();
    const semester = Number(req.body.semester);
    const academicYear = String(req.body.academicYear ?? '').trim();
    const learningGoals = String(req.body.learningGoals ?? '').trim();
    const about = String(req.body.about ?? '').trim();

    if (fullName.length < 3) {
      res.status(400).json({ ok: false, message: 'Full name must be at least 3 characters.' });
      return;
    }
    if (!college || !department || !academicYear || !Number.isInteger(semester) || semester < 1 || semester > 8) {
      res.status(400).json({
        ok: false,
        message: 'College, department, semester (1-8), and academicYear are required.',
      });
      return;
    }

    const hasLangs = Array.isArray(req.body.programmingLanguages);
    const hasTech = Array.isArray(req.body.technicalSkills);
    const hasInterests = Array.isArray(req.body.interests);

    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();

      await connection.query('UPDATE users SET full_name = ? WHERE id = ?', [fullName, userId]);

      await connection.query(
        `UPDATE student_profiles
         SET college = ?, department = ?, semester = ?, academic_year = ?,
             learning_goals = ?, about = ?
         WHERE user_id = ?`,
        [college, department, semester, academicYear, learningGoals, about, userId]
      );

      // Optional full-list sync when edited from the profile modal
      if (hasLangs || hasTech) {
        if (hasLangs) {
          await connection.query(
            `DELETE ss FROM student_skills ss
             JOIN skills s ON s.id = ss.skill_id
             WHERE ss.user_id = ? AND s.category = 'language'`,
            [userId]
          );
          for (const name of normalizeTagList(req.body.programmingLanguages)) {
            const skill = await findOrCreateSkill(connection, name, 'language');
            await connection.query(
              'INSERT IGNORE INTO student_skills (user_id, skill_id) VALUES (?, ?)',
              [userId, skill.id]
            );
          }
        }
        if (hasTech) {
          await connection.query(
            `DELETE ss FROM student_skills ss
             JOIN skills s ON s.id = ss.skill_id
             WHERE ss.user_id = ? AND s.category = 'technical'`,
            [userId]
          );
          for (const name of normalizeTagList(req.body.technicalSkills)) {
            const skill = await findOrCreateSkill(connection, name, 'technical');
            await connection.query(
              'INSERT IGNORE INTO student_skills (user_id, skill_id) VALUES (?, ?)',
              [userId, skill.id]
            );
          }
        }
      }

      if (hasInterests) {
        await connection.query('DELETE FROM student_interests WHERE user_id = ?', [userId]);
        for (const name of normalizeTagList(req.body.interests)) {
          const interest = await findOrCreateInterest(connection, name);
          await connection.query(
            'INSERT IGNORE INTO student_interests (user_id, interest_id) VALUES (?, ?)',
            [userId, interest.id]
          );
        }
      }

      await connection.query(
        `INSERT INTO activities (user_id, text, icon)
         VALUES (?, 'Updated student profile & skills', 'fa-user-pen')`,
        [userId]
      );

      await connection.commit();

      const profile = await getCompleteStudentProfile(userId);
      res.status(200).json({
        ok: true,
        message: 'Profile updated successfully.',
        profile,
      });
    } catch {
      await connection.rollback();
      res.status(500).json({ ok: false, message: 'Failed to update profile.' });
    } finally {
      connection.release();
    }
  }
);

/* ============================================================================
   2. SKILLS & INTERESTS ENDPOINTS
   ============================================================================ */

/**
 * POST /api/v1/profiles/me/skills
 * Adds a programming language or technical skill to the authenticated student.
 */
router.post(
  '/me/skills',
  requireAuth,
  requireRole('student'),
  async (req: AuthenticatedRequest, res: Response) => {
    if (!req.user) {
      res.status(401).json({ ok: false, message: 'Authentication required.' });
      return;
    }

    const name = String(req.body.name ?? '').trim();
    const category = req.body.category === 'language' ? 'language' : 'technical';

    if (!name || name.length > 80) {
      res.status(400).json({ ok: false, message: 'Skill name is required (max 80 characters).' });
      return;
    }
    if (req.body.category && req.body.category !== 'language' && req.body.category !== 'technical') {
      res.status(400).json({ ok: false, message: "Skill category must be 'language' or 'technical'." });
      return;
    }

    try {
      const skill = await findOrCreateSkill(pool, name, category);

      const [existingLink] = await pool.query<RowDataPacket[]>(
        'SELECT 1 FROM student_skills WHERE user_id = ? AND skill_id = ? LIMIT 1',
        [req.user.id, skill.id]
      );
      if (existingLink.length > 0) {
        res.status(409).json({ ok: false, message: 'This skill is already on your profile.' });
        return;
      }

      await pool.query(
        'INSERT INTO student_skills (user_id, skill_id) VALUES (?, ?)',
        [req.user.id, skill.id]
      );

      res.status(201).json({
        ok: true,
        message: 'Skill added to profile.',
        skill,
      });
    } catch {
      res.status(500).json({ ok: false, message: 'Failed to add skill.' });
    }
  }
);

/**
 * DELETE /api/v1/profiles/me/skills/:skillId
 * Removes a skill from the authenticated student's profile.
 */
router.delete(
  '/me/skills/:skillId',
  requireAuth,
  requireRole('student'),
  async (req: AuthenticatedRequest, res: Response) => {
    if (!req.user) {
      res.status(401).json({ ok: false, message: 'Authentication required.' });
      return;
    }

    const skillId = parsePositiveInt(req.params.skillId);
    if (!skillId) {
      res.status(400).json({ ok: false, message: 'Invalid skill ID.' });
      return;
    }

    try {
      const [result] = await pool.query<ResultSetHeader>(
        'DELETE FROM student_skills WHERE user_id = ? AND skill_id = ?',
        [req.user.id, skillId]
      );

      if (result.affectedRows === 0) {
        res.status(404).json({ ok: false, message: 'Skill not found on your profile.' });
        return;
      }

      res.status(200).json({ ok: true, message: 'Skill removed from profile.' });
    } catch {
      res.status(500).json({ ok: false, message: 'Failed to remove skill.' });
    }
  }
);

/**
 * POST /api/v1/profiles/me/interests
 * Adds an academic interest to the authenticated student.
 */
router.post(
  '/me/interests',
  requireAuth,
  requireRole('student'),
  async (req: AuthenticatedRequest, res: Response) => {
    if (!req.user) {
      res.status(401).json({ ok: false, message: 'Authentication required.' });
      return;
    }

    const name = String(req.body.name ?? '').trim();
    if (!name || name.length > 100) {
      res.status(400).json({ ok: false, message: 'Interest name is required (max 100 characters).' });
      return;
    }

    try {
      const interest = await findOrCreateInterest(pool, name);

      const [existingLink] = await pool.query<RowDataPacket[]>(
        'SELECT 1 FROM student_interests WHERE user_id = ? AND interest_id = ? LIMIT 1',
        [req.user.id, interest.id]
      );
      if (existingLink.length > 0) {
        res.status(409).json({ ok: false, message: 'This interest is already on your profile.' });
        return;
      }

      await pool.query(
        'INSERT INTO student_interests (user_id, interest_id) VALUES (?, ?)',
        [req.user.id, interest.id]
      );

      res.status(201).json({
        ok: true,
        message: 'Interest added to profile.',
        interest,
      });
    } catch {
      res.status(500).json({ ok: false, message: 'Failed to add interest.' });
    }
  }
);

/**
 * DELETE /api/v1/profiles/me/interests/:interestId
 * Removes an academic interest from the authenticated student's profile.
 */
router.delete(
  '/me/interests/:interestId',
  requireAuth,
  requireRole('student'),
  async (req: AuthenticatedRequest, res: Response) => {
    if (!req.user) {
      res.status(401).json({ ok: false, message: 'Authentication required.' });
      return;
    }

    const interestId = parsePositiveInt(req.params.interestId);
    if (!interestId) {
      res.status(400).json({ ok: false, message: 'Invalid interest ID.' });
      return;
    }

    try {
      const [result] = await pool.query<ResultSetHeader>(
        'DELETE FROM student_interests WHERE user_id = ? AND interest_id = ?',
        [req.user.id, interestId]
      );

      if (result.affectedRows === 0) {
        res.status(404).json({ ok: false, message: 'Interest not found on your profile.' });
        return;
      }

      res.status(200).json({ ok: true, message: 'Interest removed from profile.' });
    } catch {
      res.status(500).json({ ok: false, message: 'Failed to remove interest.' });
    }
  }
);

/* ============================================================================
   3. STUDENT PROJECTS ENDPOINTS
   ============================================================================ */

/**
 * POST /api/v1/profiles/me/projects
 * Adds a project to the authenticated student's profile.
 */
router.post(
  '/me/projects',
  requireAuth,
  requireRole('student'),
  async (req: AuthenticatedRequest, res: Response) => {
    if (!req.user) {
      res.status(401).json({ ok: false, message: 'Authentication required.' });
      return;
    }

    const title = String(req.body.title ?? '').trim();
    const description = String(req.body.description ?? '').trim();
    const techStack = String(req.body.techStack ?? req.body.tech ?? '').trim();

    if (!title || title.length > 150) {
      res.status(400).json({ ok: false, message: 'Project title is required (max 150 characters).' });
      return;
    }
    if (!description) {
      res.status(400).json({ ok: false, message: 'Project description is required.' });
      return;
    }

    try {
      const [result] = await pool.query<ResultSetHeader>(
        `INSERT INTO student_projects (user_id, title, description, tech_stack)
         VALUES (?, ?, ?, ?)`,
        [req.user.id, title, description, techStack || null]
      );

      await pool.query(
        `INSERT INTO activities (user_id, text, icon)
         VALUES (?, ?, 'fa-code-branch')`,
        [req.user.id, `Added project "${title}" to profile`]
      );

      res.status(201).json({
        ok: true,
        message: 'Project added to profile.',
        project: {
          id: result.insertId,
          title,
          description,
          tech: techStack,
          techStack,
        },
      });
    } catch {
      res.status(500).json({ ok: false, message: 'Failed to add project.' });
    }
  }
);

/**
 * PUT /api/v1/profiles/me/projects/:projectId
 * Updates an existing project owned by the authenticated student.
 */
router.put(
  '/me/projects/:projectId',
  requireAuth,
  requireRole('student'),
  async (req: AuthenticatedRequest, res: Response) => {
    if (!req.user) {
      res.status(401).json({ ok: false, message: 'Authentication required.' });
      return;
    }

    const projectId = parsePositiveInt(req.params.projectId);
    if (!projectId) {
      res.status(400).json({ ok: false, message: 'Invalid project ID.' });
      return;
    }

    const title = String(req.body.title ?? '').trim();
    const description = String(req.body.description ?? '').trim();
    const techStack = String(req.body.techStack ?? req.body.tech ?? '').trim();

    if (!title || title.length > 150) {
      res.status(400).json({ ok: false, message: 'Project title is required (max 150 characters).' });
      return;
    }
    if (!description) {
      res.status(400).json({ ok: false, message: 'Project description is required.' });
      return;
    }

    try {
      const [rows] = await pool.query<ProjectRow[]>(
        'SELECT id, user_id FROM student_projects WHERE id = ? LIMIT 1',
        [projectId]
      );
      const existing = rows[0];
      if (!existing) {
        res.status(404).json({ ok: false, message: 'Project not found.' });
        return;
      }
      if (existing.user_id !== req.user.id) {
        res.status(403).json({ ok: false, message: 'Forbidden: you can only edit your own projects.' });
        return;
      }

      await pool.query(
        `UPDATE student_projects
         SET title = ?, description = ?, tech_stack = ?
         WHERE id = ? AND user_id = ?`,
        [title, description, techStack || null, projectId, req.user.id]
      );

      res.status(200).json({
        ok: true,
        message: 'Project updated successfully.',
        project: {
          id: projectId,
          title,
          description,
          tech: techStack,
          techStack,
        },
      });
    } catch {
      res.status(500).json({ ok: false, message: 'Failed to update project.' });
    }
  }
);

/**
 * DELETE /api/v1/profiles/me/projects/:projectId
 * Deletes an existing project owned by the authenticated student.
 */
router.delete(
  '/me/projects/:projectId',
  requireAuth,
  requireRole('student'),
  async (req: AuthenticatedRequest, res: Response) => {
    if (!req.user) {
      res.status(401).json({ ok: false, message: 'Authentication required.' });
      return;
    }

    const projectId = parsePositiveInt(req.params.projectId);
    if (!projectId) {
      res.status(400).json({ ok: false, message: 'Invalid project ID.' });
      return;
    }

    try {
      const [rows] = await pool.query<ProjectRow[]>(
        'SELECT id, user_id FROM student_projects WHERE id = ? LIMIT 1',
        [projectId]
      );
      const existing = rows[0];
      if (!existing) {
        res.status(404).json({ ok: false, message: 'Project not found.' });
        return;
      }
      if (existing.user_id !== req.user.id) {
        res.status(403).json({ ok: false, message: 'Forbidden: you can only delete your own projects.' });
        return;
      }

      await pool.query(
        'DELETE FROM student_projects WHERE id = ? AND user_id = ?',
        [projectId, req.user.id]
      );

      res.status(200).json({ ok: true, message: 'Project deleted successfully.' });
    } catch {
      res.status(500).json({ ok: false, message: 'Failed to delete project.' });
    }
  }
);

/* ============================================================================
   3B. STUDENT PROFILE PICTURE ENDPOINTS
   ============================================================================ */

/**
 * POST /api/v1/profiles/me/avatar/upload-url
 * Issues a single-use signed upload URL for updating the authenticated student's avatar.
 */
router.post(
  '/me/avatar/upload-url',
  requireAuth,
  requireRole('student'),
  async (req: AuthenticatedRequest, res: Response) => {
    if (!req.user) {
      res.status(401).json({ ok: false, message: 'Authentication required.' });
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

    try {
      const uniqueId = `${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;
      const objectPath = `avatars/u_${req.user.id}_${uniqueId}.${avatarCheck.ext}`;
      const signed = await createSignedUploadUrl(objectPath);

      res.status(200).json({
        ok: true,
        upload: {
          signedUrl: signed.signedUrl,
          token: signed.token,
          objectPath: signed.path,
          maxFileBytes: MAX_AVATAR_BYTES,
        },
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to authorize profile picture upload.';
      res.status(500).json({ ok: false, message });
    }
  }
);

/**
 * PUT /api/v1/profiles/me/avatar
 * Confirms an uploaded avatar in Supabase Storage and links it to the authenticated student.
 */
router.put(
  '/me/avatar',
  requireAuth,
  requireRole('student'),
  async (req: AuthenticatedRequest, res: Response) => {
    if (!req.user) {
      res.status(401).json({ ok: false, message: 'Authentication required.' });
      return;
    }

    const userId = req.user.id;
    const objectPath = String(req.body?.objectPath ?? '').trim().replace(/^\/+/, '');
    const expectedRegex = buildProfileAvatarPathRegex(userId);

    if (!objectPath || !expectedRegex.test(objectPath)) {
      res.status(400).json({
        ok: false,
        message: 'Invalid or unauthorized profile picture storage path.',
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

    try {
      const verifyResult = await verifyStoredAvatarObject(objectPath);
      if (!verifyResult.ok) {
        res.status(verifyResult.status).json({ ok: false, message: verifyResult.message });
        return;
      }

      const [existingRows] = await pool.query<RowDataPacket[]>(
        'SELECT avatar_path FROM student_profiles WHERE user_id = ? LIMIT 1',
        [userId]
      );
      const oldAvatarPath = existingRows[0]?.avatar_path as string | null | undefined;

      try {
        await pool.query(
          'UPDATE student_profiles SET avatar_path = ? WHERE user_id = ?',
          [objectPath, userId]
        );
        await pool.query(
          `INSERT INTO activities (user_id, text, icon)
           VALUES (?, 'Updated profile picture', 'fa-camera')`,
          [userId]
        );
      } catch (dbErr) {
        await deleteStorageObject(objectPath).catch(() => {});
        throw dbErr;
      }

      if (oldAvatarPath && oldAvatarPath !== objectPath && isAvatarObjectPath(oldAvatarPath)) {
        await deleteStorageObject(oldAvatarPath).catch(() => {});
      }

      const profile = await getCompleteStudentProfile(userId);
      res.status(200).json({
        ok: true,
        message: 'Profile picture updated successfully.',
        profile,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to update profile picture.';
      res.status(500).json({ ok: false, message });
    }
  }
);

/**
 * DELETE /api/v1/profiles/me/avatar
 * Removes the authenticated student's custom profile picture and falls back to initials.
 */
router.delete(
  '/me/avatar',
  requireAuth,
  requireRole('student'),
  async (req: AuthenticatedRequest, res: Response) => {
    if (!req.user) {
      res.status(401).json({ ok: false, message: 'Authentication required.' });
      return;
    }

    const userId = req.user.id;
    try {
      const [existingRows] = await pool.query<RowDataPacket[]>(
        'SELECT avatar_path FROM student_profiles WHERE user_id = ? LIMIT 1',
        [userId]
      );
      const oldAvatarPath = existingRows[0]?.avatar_path as string | null | undefined;

      await pool.query(
        'UPDATE student_profiles SET avatar_path = NULL WHERE user_id = ?',
        [userId]
      );

      if (oldAvatarPath && isAvatarObjectPath(oldAvatarPath)) {
        await deleteStorageObject(oldAvatarPath).catch(() => {});
      }

      const profile = await getCompleteStudentProfile(userId);
      res.status(200).json({
        ok: true,
        message: 'Profile picture removed.',
        profile,
      });
    } catch {
      res.status(500).json({ ok: false, message: 'Failed to remove profile picture.' });
    }
  }
);

/* ============================================================================
   4. PUBLIC STUDENT PROFILE ENDPOINTS (keep after `/me` routes)
   ============================================================================ */

/**
 * GET /api/v1/profiles/:userId/avatar
 * Redirects authenticated users to a short-lived signed Supabase URL for the student's avatar.
 */
router.get('/:userId/avatar', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const userId = parsePositiveInt(req.params.userId);
  if (!userId) {
    res.status(400).json({ ok: false, message: 'Invalid user ID.' });
    return;
  }

  try {
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT sp.avatar_path
       FROM users u
       JOIN student_profiles sp ON sp.user_id = u.id
       WHERE u.id = ? AND u.role = 'student' AND u.is_active = TRUE
       LIMIT 1`,
      [userId]
    );
    const avatarPath = rows[0]?.avatar_path as string | null | undefined;
    if (!avatarPath || !isAvatarObjectPath(avatarPath)) {
      res.status(404).json({ ok: false, message: 'Profile picture not found.' });
      return;
    }

    const signedUrl = await createSignedReadUrl(avatarPath, { expiresInSeconds: 300 });
    res.setHeader('Cache-Control', 'private, max-age=240');
    res.redirect(302, signedUrl);
  } catch {
    res.status(500).json({ ok: false, message: 'Failed to load profile picture.' });
  }
});

/**
 * GET /api/v1/profiles/:userId
 * Returns a student's public profile (requires authentication).
 */
router.get('/:userId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const userId = parsePositiveInt(req.params.userId);
  if (!userId) {
    res.status(400).json({ ok: false, message: 'Invalid user ID.' });
    return;
  }

  try {
    const profile = await getCompleteStudentProfile(userId);
    if (!profile) {
      res.status(404).json({ ok: false, message: 'Student profile not found.' });
      return;
    }

    res.status(200).json({ ok: true, profile });
  } catch {
    res.status(500).json({ ok: false, message: 'Failed to load student profile.' });
  }
});

export default router;
