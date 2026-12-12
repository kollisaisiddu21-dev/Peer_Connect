import { Router, Response } from 'express';
import { RowDataPacket } from 'mysql2';
import pool from '../config/db.js';
import {
  AuthenticatedRequest,
  requireAuth,
  requireRole,
} from '../middleware/auth.middleware.js';
import {
  calculatePeerMatch,
  getPublicProfileById,
  hydratePublicProfiles,
} from '../utils/peerHelper.js';

const router = Router();

interface StudentQueryRow extends RowDataPacket {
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

interface ConnRow extends RowDataPacket {
  id: number;
  from_user_id: number;
  to_user_id: number;
  status: 'pending' | 'accepted';
}

/* ============================================================================
   1. DISCOVER STUDENTS (GET /api/v1/peers)
   ============================================================================ */
router.get(
  '/',
  requireAuth,
  requireRole('student'),
  async (req: AuthenticatedRequest, res: Response) => {
    if (!req.user) {
      res.status(401).json({ ok: false, message: 'Authentication required.' });
      return;
    }

    const userId = req.user.id;
    const q = String(req.query.q ?? '').trim();
    const department = String(req.query.department ?? req.query.dept ?? '').trim().toUpperCase();
    const semesterRaw = req.query.semester ?? req.query.sem;
    const language = String(req.query.language ?? req.query.lang ?? '').trim();
    const skill = String(req.query.skill ?? '').trim();
    const interest = String(req.query.interest ?? '').trim();
    const sort = String(req.query.sort ?? 'match').trim().toLowerCase();

    const conditions: string[] = [
      "u.role = 'student'",
      'u.is_active = TRUE',
      'u.id != ?',
    ];
    const params: Array<string | number> = [userId];

    if (q) {
      const like = `%${q}%`;
      conditions.push('(u.full_name LIKE ? OR sp.usn LIKE ? OR sp.department LIKE ?)');
      params.push(like, like, like);
    }

    if (department) {
      conditions.push('sp.department = ?');
      params.push(department);
    }

    if (semesterRaw !== undefined && String(semesterRaw).trim() !== '') {
      const sem = Number(semesterRaw);
      if (Number.isInteger(sem) && sem >= 1 && sem <= 8) {
        conditions.push('sp.semester = ?');
        params.push(sem);
      }
    }

    if (language) {
      conditions.push(
        `EXISTS (
          SELECT 1 FROM student_skills ss
          JOIN skills s ON s.id = ss.skill_id
          WHERE ss.user_id = u.id AND s.category = 'language' AND LOWER(s.name) = LOWER(?)
        )`
      );
      params.push(language);
    }

    if (skill) {
      conditions.push(
        `EXISTS (
          SELECT 1 FROM student_skills ss
          JOIN skills s ON s.id = ss.skill_id
          WHERE ss.user_id = u.id AND LOWER(s.name) = LOWER(?)
        )`
      );
      params.push(skill);
    }

    if (interest) {
      conditions.push(
        `EXISTS (
          SELECT 1 FROM student_interests si
          JOIN interests i ON i.id = si.interest_id
          WHERE si.user_id = u.id AND LOWER(i.name) = LOWER(?)
        )`
      );
      params.push(interest);
    }

    try {
      const currentProfile = await getPublicProfileById(userId);
      const [rows] = await pool.query<StudentQueryRow[]>(
        `SELECT u.id, u.full_name, sp.usn, sp.college, sp.department,
                sp.semester, sp.academic_year, sp.learning_goals, sp.about, sp.avatar_path
         FROM users u
         JOIN student_profiles sp ON sp.user_id = u.id
         WHERE ${conditions.join(' AND ')}
         ORDER BY u.full_name ASC`,
        params
      );

      const candidates = await hydratePublicProfiles(rows);

      const [connRows] = await pool.query<ConnRow[]>(
        'SELECT id, from_user_id, to_user_id, status FROM connections WHERE from_user_id = ? OR to_user_id = ?',
        [userId, userId]
      );

      const connByPeer = new Map<number, { status: string; connectionId: number }>();
      for (const c of connRows) {
        const peerId = c.from_user_id === userId ? c.to_user_id : c.from_user_id;
        if (c.status === 'accepted') {
          connByPeer.set(peerId, { status: 'connected', connectionId: c.id });
        } else {
          connByPeer.set(peerId, {
            status: c.from_user_id === userId ? 'pending_sent' : 'pending_received',
            connectionId: c.id,
          });
        }
      }

      const peers = candidates.map((candidate) => {
        const match = currentProfile
          ? calculatePeerMatch(currentProfile, candidate)
          : { percentage: 0, matchedSkills: [], matchedInterests: [] };
        const conn = connByPeer.get(candidate.id) || { status: 'none', connectionId: null };
        return {
          ...candidate,
          match,
          connectionStatus: conn.status,
          connectionId: conn.connectionId,
        };
      });

      peers.sort((a, b) => {
        if (sort === 'name') return a.fullName.localeCompare(b.fullName);
        if (sort === 'semester') return Number(a.semester) - Number(b.semester);
        return b.match.percentage - a.match.percentage;
      });

      res.status(200).json({
        ok: true,
        count: peers.length,
        peers,
      });
    } catch {
      res.status(500).json({ ok: false, message: 'Failed to discover students.' });
    }
  }
);

/* ============================================================================
   2. GET SUGGESTED PEERS (GET /api/v1/peers/suggestions)
   ============================================================================ */
router.get(
  '/suggestions',
  requireAuth,
  requireRole('student'),
  async (req: AuthenticatedRequest, res: Response) => {
    if (!req.user) {
      res.status(401).json({ ok: false, message: 'Authentication required.' });
      return;
    }

    const userId = req.user.id;

    try {
      const currentProfile = await getPublicProfileById(userId);
      if (!currentProfile) {
        res.status(404).json({ ok: false, message: 'Student profile not found.' });
        return;
      }

      const [rows] = await pool.query<StudentQueryRow[]>(
        `SELECT u.id, u.full_name, sp.usn, sp.college, sp.department,
                sp.semester, sp.academic_year, sp.learning_goals, sp.about, sp.avatar_path
         FROM users u
         JOIN student_profiles sp ON sp.user_id = u.id
         WHERE u.role = 'student'
           AND u.is_active = TRUE
           AND u.id != ?
           AND NOT EXISTS (
             SELECT 1 FROM connections c
             WHERE c.status = 'accepted'
               AND ((c.from_user_id = ? AND c.to_user_id = u.id)
                 OR (c.from_user_id = u.id AND c.to_user_id = ?))
           )`,
        [userId, userId, userId]
      );

      const candidates = await hydratePublicProfiles(rows);

      const suggestions = candidates
        .map((candidate) => {
          const match = calculatePeerMatch(currentProfile, candidate);
          return {
            ...candidate,
            match,
          };
        })
        .sort((a, b) => {
          if (b.match.percentage !== a.match.percentage) {
            return b.match.percentage - a.match.percentage;
          }
          const bTotal = b.match.matchedSkills.length + b.match.matchedInterests.length;
          const aTotal = a.match.matchedSkills.length + a.match.matchedInterests.length;
          return bTotal - aTotal;
        });

      res.status(200).json({
        ok: true,
        count: suggestions.length,
        suggestions,
      });
    } catch {
      res.status(500).json({ ok: false, message: 'Failed to generate peer suggestions.' });
    }
  }
);

export default router;
