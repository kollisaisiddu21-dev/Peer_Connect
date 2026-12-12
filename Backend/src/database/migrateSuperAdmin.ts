import 'dotenv/config';
import { RowDataPacket } from 'mysql2';
import pool from '../config/db.js';

interface ColumnRow extends RowDataPacket {
  COLUMN_NAME: string;
}

interface AdminRow extends RowDataPacket {
  id: number;
  email: string;
}

/**
 * Safely and idempotently adds `is_super_admin` to `users` if missing,
 * and designates the configured project-owner administrator as Super Admin.
 */
async function migrateSuperAdmin(): Promise<void> {
  const dbName = process.env.DB_NAME || 'peer_portal';
  const ownerEmail = String(process.env.ADMIN_EMAIL ?? '').trim().toLowerCase();

  try {
    const [cols] = await pool.query<ColumnRow[]>(
      `SELECT COLUMN_NAME
       FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'users' AND COLUMN_NAME = 'is_super_admin'`,
      [dbName]
    );

    if (cols.length === 0) {
      await pool.query(
        'ALTER TABLE users ADD COLUMN is_super_admin BOOLEAN NOT NULL DEFAULT FALSE AFTER role'
      );
      console.log('Added column users.is_super_admin.');
    } else {
      console.log('Column users.is_super_admin already exists.');
    }

    if (ownerEmail) {
      await pool.query('UPDATE users SET is_super_admin = FALSE');
      const [ownerRows] = await pool.query<AdminRow[]>(
        "SELECT id, email FROM users WHERE role = 'admin' AND LOWER(email) = LOWER(?) LIMIT 1",
        [ownerEmail]
      );
      if (ownerRows[0]) {
        await pool.query('UPDATE users SET is_super_admin = TRUE WHERE id = ?', [
          ownerRows[0].id,
        ]);
        console.log(`Designated ${ownerRows[0].email} as the Super Admin.`);
      } else {
        console.warn(`No admin account found matching ADMIN_EMAIL (${ownerEmail}).`);
      }
    } else {
      const [superRows] = await pool.query<AdminRow[]>(
        "SELECT id, email FROM users WHERE role = 'admin' AND is_super_admin = TRUE LIMIT 1"
      );
      if (superRows.length === 0) {
        const [firstAdmin] = await pool.query<AdminRow[]>(
          "SELECT id, email FROM users WHERE role = 'admin' ORDER BY id ASC LIMIT 1"
        );
        if (firstAdmin[0]) {
          await pool.query('UPDATE users SET is_super_admin = TRUE WHERE id = ?', [
            firstAdmin[0].id,
          ]);
          console.log(`Designated ${firstAdmin[0].email} as the Super Admin.`);
        }
      }
    }
  } finally {
    await pool.end();
  }
}

migrateSuperAdmin().catch((err: unknown) => {
  const message = err instanceof Error ? err.message : 'Unknown error';
  console.error('Super Admin migration failed:', message);
  process.exit(1);
});
