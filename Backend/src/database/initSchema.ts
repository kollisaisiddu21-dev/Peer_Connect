import 'dotenv/config';
import fs from 'node:fs/promises';
import path from 'node:path';
import mysql from 'mysql2/promise';

/**
 * Safely initializes the Peer Portal MySQL schema against the configured
 * `peer_portal` database using CREATE TABLE IF NOT EXISTS statements.
 */
async function initSchema(): Promise<void> {
  const schemaPath = path.resolve(__dirname, '..', '..', '..', 'Database', 'schema.sql');
  const sql = await fs.readFile(schemaPath, 'utf8');

  const useSsl = process.env.DB_SSL === 'true';

  const connection = await mysql.createConnection({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'peer_portal',
    ...(useSsl ? { ssl: { rejectUnauthorized: true } } : {}),
    multipleStatements: true,
  });

  try {
    await connection.query(sql);
    const [rows] = await connection.query<mysql.RowDataPacket[]>('SHOW TABLES');
    const tableNames = rows.map((row) => Object.values(row)[0]);

    console.log(`Schema initialized in database "${process.env.DB_NAME || 'peer_portal'}".`);
    console.log(`Tables present (${tableNames.length}):`, tableNames.join(', '));
  } finally {
    await connection.end();
  }
}

initSchema().catch((err: unknown) => {
  const message = err instanceof Error ? err.message : 'Unknown database error';
  console.error('Schema initialization failed:', message);
  process.exit(1);
});
