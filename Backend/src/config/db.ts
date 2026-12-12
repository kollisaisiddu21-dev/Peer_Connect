import mysql from 'mysql2/promise';

const useSsl = process.env.DB_SSL === 'true';

/**
 * Reusable MySQL connection pool configured from environment variables.
 * Keep credentials in `.env` (never hardcode them here).
 */
const pool = mysql.createPool({
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'peer_portal',
  ...(useSsl ? { ssl: { rejectUnauthorized: true } } : {}),
  waitForConnections: true,
  connectionLimit: 5,
  queueLimit: 0,
  enableKeepAlive: true,
});

export default pool;
