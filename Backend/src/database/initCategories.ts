import 'dotenv/config';
import { RowDataPacket } from 'mysql2';
import pool from '../config/db.js';

/**
 * Default resource categories matching Frontend/js/storage.js (DEFAULT_CATEGORIES).
 */
const DEFAULT_CATEGORIES = [
  {
    name: 'Study Notes',
    icon: 'fa-book-open',
    description:
      'Structured lecture notes, unit summaries, and revision sheets shared by toppers and peers.',
  },
  {
    name: 'Tutorials',
    icon: 'fa-chalkboard-user',
    description:
      'Step-by-step walkthroughs, coding guides, and concept deep-dives for practical mastery.',
  },
  {
    name: 'Previous Year Question Papers',
    icon: 'fa-file-circle-question',
    description:
      'Semester exam papers, internal assessment archives, and solved question banks.',
  },
  {
    name: 'Lab Manuals',
    icon: 'fa-flask',
    description:
      'Verified laboratory experiments, circuit diagrams, code listings, and viva preparation.',
  },
  {
    name: 'Assignments',
    icon: 'fa-clipboard-check',
    description:
      'Reference assignment formats, problem sets, and collaborative solution approaches.',
  },
  {
    name: 'Reference Materials',
    icon: 'fa-layer-group',
    description:
      'Curated cheat sheets, syllabus blueprints, project templates, and textbook guides.',
  },
];

interface CountRow extends RowDataPacket {
  total: number;
}

/**
 * Idempotently inserts the default resource categories into MySQL `categories`.
 * Existing categories are preserved without creating duplicates.
 */
async function initCategories(): Promise<void> {
  try {
    let inserted = 0;
    for (const cat of DEFAULT_CATEGORIES) {
      const [result] = await pool.query<import('mysql2').ResultSetHeader>(
        `INSERT IGNORE INTO categories (name, icon, description, is_active)
         VALUES (?, ?, ?, TRUE)`,
        [cat.name, cat.icon, cat.description]
      );
      if (result.affectedRows > 0) {
        inserted += 1;
      }
    }

    const [[countRow]] = await pool.query<CountRow[]>(
      'SELECT COUNT(*) AS total FROM categories'
    );

    console.log(
      `Categories initialization complete. Newly inserted: ${inserted}. Total categories in DB: ${countRow.total}.`
    );
  } finally {
    await pool.end();
  }
}

initCategories().catch((err: unknown) => {
  const message = err instanceof Error ? err.message : 'Unknown error';
  console.error('Category initialization failed:', message);
  process.exit(1);
});
