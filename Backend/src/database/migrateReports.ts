import 'dotenv/config';
import { RowDataPacket } from 'mysql2';
import pool from '../config/db.js';

interface ColumnInfoRow extends RowDataPacket {
  COLUMN_NAME: string;
  COLUMN_TYPE: string;
  IS_NULLABLE: string;
}

interface IndexInfoRow extends RowDataPacket {
  INDEX_NAME: string;
}

interface ConstraintInfoRow extends RowDataPacket {
  CONSTRAINT_NAME: string;
}

interface DuplicatePendingRow extends RowDataPacket {
  report_type: string;
  target_id: number;
  reported_by: number;
  dup_count: number;
  report_ids: string;
}

/**
 * Safely and idempotently migrates the `reports` table to support both
 * resource reports and student reports without deleting existing records.
 */
async function migrateReports(): Promise<void> {
  const dbName = process.env.DB_NAME || 'peer_portal';

  try {
    const [cols] = await pool.query<ColumnInfoRow[]>(
      `SELECT COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE
       FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'reports'`,
      [dbName]
    );

    const colMap = new Map<string, ColumnInfoRow>();
    for (const c of cols) {
      colMap.set(c.COLUMN_NAME, c);
    }

    if (!colMap.has('report_type')) {
      await pool.query(
        "ALTER TABLE reports ADD COLUMN report_type ENUM('resource', 'student') NOT NULL DEFAULT 'resource' AFTER id"
      );
      console.log('Added column reports.report_type.');
    } else {
      console.log('Column reports.report_type already exists.');
    }

    if (!colMap.has('reported_user_id')) {
      await pool.query(
        'ALTER TABLE reports ADD COLUMN reported_user_id INT UNSIGNED NULL AFTER resource_title'
      );
      console.log('Added column reports.reported_user_id.');
    } else {
      console.log('Column reports.reported_user_id already exists.');
    }

    const resTitleCol = colMap.get('resource_title');
    if (resTitleCol && resTitleCol.IS_NULLABLE === 'NO') {
      await pool.query('ALTER TABLE reports MODIFY COLUMN resource_title VARCHAR(200) NULL');
      console.log('Updated reports.resource_title to allow NULL.');
    }

    const statusCol = colMap.get('status');
    if (statusCol && !statusCol.COLUMN_TYPE.includes('Resolved (Blocked)')) {
      await pool.query(
        "ALTER TABLE reports MODIFY COLUMN status ENUM('Pending', 'Dismissed', 'Resolved (Removed)', 'Resolved (Blocked)') NOT NULL DEFAULT 'Pending'"
      );
      console.log('Extended reports.status ENUM.');
    }

    const [indexes] = await pool.query<IndexInfoRow[]>(
      `SELECT DISTINCT INDEX_NAME
       FROM INFORMATION_SCHEMA.STATISTICS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'reports'`,
      [dbName]
    );
    const indexNames = new Set(indexes.map((i) => i.INDEX_NAME));

    if (!indexNames.has('idx_reports_type_status')) {
      await pool.query('CREATE INDEX idx_reports_type_status ON reports (report_type, status)');
      console.log('Created index idx_reports_type_status.');
    }
    if (!indexNames.has('idx_reports_reported_user')) {
      await pool.query('CREATE INDEX idx_reports_reported_user ON reports (reported_user_id)');
      console.log('Created index idx_reports_reported_user.');
    }
    if (!indexNames.has('idx_reports_duplicate_check')) {
      await pool.query(
        'CREATE INDEX idx_reports_duplicate_check ON reports (reported_by, report_type, resource_id, reported_user_id, status)'
      );
      console.log('Created index idx_reports_duplicate_check.');
    }

    const [constraints] = await pool.query<ConstraintInfoRow[]>(
      `SELECT CONSTRAINT_NAME
       FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'reports' AND CONSTRAINT_TYPE = 'FOREIGN KEY'`,
      [dbName]
    );
    const fkNames = new Set(constraints.map((c) => c.CONSTRAINT_NAME));

    if (!fkNames.has('fk_reports_reported_user')) {
      await pool.query(
        'ALTER TABLE reports ADD CONSTRAINT fk_reports_reported_user FOREIGN KEY (reported_user_id) REFERENCES users(id) ON DELETE SET NULL'
      );
      console.log('Added foreign key fk_reports_reported_user.');
    }

    if (!colMap.has('pending_dedup_key') || !indexNames.has('uq_reports_pending_dedup')) {
      const [dupRows] = await pool.query<DuplicatePendingRow[]>(
        `SELECT
           report_type,
           CASE WHEN report_type = 'resource' THEN resource_id ELSE reported_user_id END AS target_id,
           reported_by,
           COUNT(*) AS dup_count,
           GROUP_CONCAT(id ORDER BY id) AS report_ids
         FROM reports
         WHERE status = 'Pending'
           AND reported_by IS NOT NULL
           AND (CASE WHEN report_type = 'resource' THEN resource_id ELSE reported_user_id END) IS NOT NULL
         GROUP BY report_type, target_id, reported_by
         HAVING COUNT(*) > 1`
      );

      if (dupRows.length > 0) {
        const details = dupRows
          .map(
            (r) =>
              `type=${r.report_type}, target_id=${r.target_id}, reported_by=${r.reported_by}, ids=[${r.report_ids}]`
          )
          .join('; ');
        throw new Error(
          `Cannot add uq_reports_pending_dedup: existing duplicate Pending reports found (${details}). Resolve or dismiss duplicates before re-running.`
        );
      }
    }

    if (!colMap.has('pending_dedup_key')) {
      await pool.query(
        `ALTER TABLE reports
         ADD COLUMN pending_dedup_key VARCHAR(100) GENERATED ALWAYS AS (
           CASE
             WHEN status = 'Pending'
               AND reported_by IS NOT NULL
               AND (CASE WHEN report_type = 'resource' THEN resource_id ELSE reported_user_id END) IS NOT NULL
             THEN CONCAT(
               report_type,
               ':',
               CASE WHEN report_type = 'resource' THEN resource_id ELSE reported_user_id END,
               ':',
               reported_by
             )
             ELSE NULL
           END
         ) VIRTUAL AFTER status`
      );
      console.log('Added generated column reports.pending_dedup_key.');
    } else {
      console.log('Column reports.pending_dedup_key already exists.');
    }

    if (!indexNames.has('uq_reports_pending_dedup')) {
      await pool.query('ALTER TABLE reports ADD UNIQUE KEY uq_reports_pending_dedup (pending_dedup_key)');
      console.log('Created unique key uq_reports_pending_dedup.');
    } else {
      console.log('Unique key uq_reports_pending_dedup already exists.');
    }

    console.log('Reports migration completed successfully.');
  } finally {
    await pool.end();
  }
}

migrateReports().catch((err: unknown) => {
  const message = err instanceof Error ? err.message : 'Unknown error';
  console.error('Reports migration failed:', message);
  process.exit(1);
});
