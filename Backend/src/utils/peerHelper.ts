import { RowDataPacket } from 'mysql2';
import pool from '../config/db.js';
import { buildAvatarUrl } from './avatarHelper.js';

export interface PublicPeerProfile {
  id: number;
  fullName: string;
  usn: string;
  college: string;
  department: string;
  semester: string;
  academicYear: string;
  learningGoals: string;
  about: string;
  avatar: string;
  programmingLanguages: string[];
  technicalSkills: string[];
  interests: string[];
}

interface StudentRow extends RowDataPacket {
  id: number;
  full_name: string;
  usn: string;
  college: string;
  department: string;
  semester: number;
  academic_year: string;
  learning_goals: string | null;
  about: string | null;
  avatar_path: string | null;
}

interface UserSkillRow extends RowDataPacket {
  user_id: number;
  name: string;
  category: 'language' | 'technical';
}

interface UserInterestRow extends RowDataPacket {
  user_id: number;
  name: string;
}

function normalizeTag(tag: string): string {
  const t = String(tag || '').trim().toLowerCase();
  if (t === 'dsa') return 'data structures and algorithms';
  return t;
}

/**
 * Hydrates public student profiles (without email, password_hash, or private fields)
 * along with their programming languages, technical skills, and interests.
 */
export async function hydratePublicProfiles(
  studentRows: StudentRow[]
): Promise<PublicPeerProfile[]> {
  if (studentRows.length === 0) return [];

  const userIds = studentRows.map((r) => r.id);
  const placeholders = userIds.map(() => '?').join(',');

  const [skillRows] = await pool.query<UserSkillRow[]>(
    `SELECT ss.user_id, s.name, s.category
     FROM student_skills ss
     JOIN skills s ON s.id = ss.skill_id
     WHERE ss.user_id IN (${placeholders})
     ORDER BY s.name ASC`,
    userIds
  );

  const [interestRows] = await pool.query<UserInterestRow[]>(
    `SELECT si.user_id, i.name
     FROM student_interests si
     JOIN interests i ON i.id = si.interest_id
     WHERE si.user_id IN (${placeholders})
     ORDER BY i.name ASC`,
    userIds
  );

  const langsByUser = new Map<number, string[]>();
  const techByUser = new Map<number, string[]>();
  for (const s of skillRows) {
    const map = s.category === 'language' ? langsByUser : techByUser;
    const list = map.get(s.user_id) || [];
    list.push(s.name);
    map.set(s.user_id, list);
  }

  const interestsByUser = new Map<number, string[]>();
  for (const i of interestRows) {
    const list = interestsByUser.get(i.user_id) || [];
    list.push(i.name);
    interestsByUser.set(i.user_id, list);
  }

  return studentRows.map((row) => ({
    id: row.id,
    fullName: row.full_name,
    usn: row.usn,
    college: row.college,
    department: row.department,
    semester: String(row.semester),
    academicYear: row.academic_year,
    learningGoals: row.learning_goals || '',
    about: row.about || '',
    avatar: buildAvatarUrl(row.id, row.avatar_path),
    programmingLanguages: langsByUser.get(row.id) || [],
    technicalSkills: techByUser.get(row.id) || [],
    interests: interestsByUser.get(row.id) || [],
  }));
}

export async function getPublicProfileById(
  userId: number
): Promise<PublicPeerProfile | null> {
  const [rows] = await pool.query<StudentRow[]>(
    `SELECT u.id, u.full_name, sp.usn, sp.college, sp.department,
            sp.semester, sp.academic_year, sp.learning_goals, sp.about, sp.avatar_path
     FROM users u
     JOIN student_profiles sp ON sp.user_id = u.id
     WHERE u.id = ? AND u.role = 'student' AND u.is_active = TRUE
     LIMIT 1`,
    [userId]
  );
  const profiles = await hydratePublicProfiles(rows);
  return profiles[0] || null;
}

/**
 * Transparent weighted skill & interest match calculation:
 * - Skills weight: 1.2 each
 * - Interests weight: 1.0 each
 */
export function calculatePeerMatch(
  baseStudent: PublicPeerProfile,
  candidateStudent: PublicPeerProfile
) {
  const baseSkills = new Map<string, string>();
  [...baseStudent.programmingLanguages, ...baseStudent.technicalSkills].forEach((s) => {
    const norm = normalizeTag(s);
    if (norm && !baseSkills.has(norm)) baseSkills.set(norm, s);
  });

  const candSkills = new Map<string, string>();
  [...candidateStudent.programmingLanguages, ...candidateStudent.technicalSkills].forEach((s) => {
    const norm = normalizeTag(s);
    if (norm && !candSkills.has(norm)) candSkills.set(norm, s);
  });

  const baseInts = new Map<string, string>();
  baseStudent.interests.forEach((i) => {
    const norm = normalizeTag(i);
    if (norm && !baseInts.has(norm)) baseInts.set(norm, i);
  });

  const candInts = new Map<string, string>();
  candidateStudent.interests.forEach((i) => {
    const norm = normalizeTag(i);
    if (norm && !candInts.has(norm)) candInts.set(norm, i);
  });

  const matchedSkills: string[] = [];
  baseSkills.forEach((label, norm) => {
    if (candSkills.has(norm)) matchedSkills.push(candSkills.get(norm) || label);
  });

  const matchedInterests: string[] = [];
  baseInts.forEach((label, norm) => {
    if (candInts.has(norm)) matchedInterests.push(candInts.get(norm) || label);
  });

  const SKILL_WEIGHT = 1.2;
  const INT_WEIGHT = 1.0;
  const totalBaseWeight = baseSkills.size * SKILL_WEIGHT + baseInts.size * INT_WEIGHT;

  if (totalBaseWeight === 0) {
    return { percentage: 0, matchedSkills, matchedInterests };
  }

  const matchedWeight =
    matchedSkills.length * SKILL_WEIGHT + matchedInterests.length * INT_WEIGHT;
  const percentage = Math.min(100, Math.round((matchedWeight / totalBaseWeight) * 100));

  return { percentage, matchedSkills, matchedInterests };
}
