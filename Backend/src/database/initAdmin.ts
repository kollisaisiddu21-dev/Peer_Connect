import 'dotenv/config';
import bcrypt from 'bcrypt';
import { RowDataPacket } from 'mysql2';
import pool from '../config/db.js';

const BCRYPT_ROUNDS = 10;

interface AdminRow extends RowDataPacket {
  id: number;
  email: string;
}

/**
 * Initializes or updates the single protected administrator account
 * using ADMIN_NAME, ADMIN_EMAIL, and ADMIN_PASSWORD from `.env`.
 * Never hardcodes admin credentials in source code.
 */
async function initAdmin(): Promise<void> {
  const adminName = String(process.env.ADMIN_NAME ?? 'Peer Portal Admin').trim();
  const adminEmail = String(process.env.ADMIN_EMAIL ?? '').trim().toLowerCase();
  const adminPassword = String(process.env.ADMIN_PASSWORD ?? '');

  if (!adminEmail || !adminPassword) {
    console.error(
      'ADMIN_EMAIL and ADMIN_PASSWORD must be set in Backend/.env before running npm run admin:init.'
    );
    process.exit(1);
  }

  if (adminPassword.length < 8) {
    console.error('ADMIN_PASSWORD must be at least 8 characters long.');
    process.exit(1);
  }

  const passwordHash = await bcrypt.hash(adminPassword, BCRYPT_ROUNDS);

  try {
    const [existingAdmins] = await pool.query<AdminRow[]>(
      "SELECT id, email FROM users WHERE role = 'admin' AND is_super_admin = TRUE LIMIT 1"
    );

    if (existingAdmins[0]) {
      await pool.query(
        'UPDATE users SET full_name = ?, email = ?, password_hash = ?, is_super_admin = TRUE, is_active = TRUE WHERE id = ?',
        [adminName, adminEmail, passwordHash, existingAdmins[0].id]
      );
      console.log(`Updated protected Super Admin account (${adminEmail}).`);
    } else {
      await pool.query(
        `INSERT INTO users (full_name, email, password_hash, role, is_super_admin, is_active)
         VALUES (?, ?, ?, 'admin', TRUE, TRUE)`,
        [adminName, adminEmail, passwordHash]
      );
      console.log(`Created protected Super Admin account (${adminEmail}).`);
    }
  } finally {
    await pool.end();
  }
}

initAdmin().catch((err: unknown) => {
  const message = err instanceof Error ? err.message : 'Unknown error';
  console.error('Admin initialization failed:', message);
  process.exit(1);
});
