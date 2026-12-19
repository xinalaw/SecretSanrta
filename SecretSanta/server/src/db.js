import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// DATE отдаём строкой «ГГГГ-ММ-ДД», чтобы не было сдвигов из-за часовых поясов.
pg.types.setTypeParser(1082, (value) => value);

const connectionString =
  process.env.DATABASE_URL || 'postgres://santa:santa@localhost:5432/santa';

// Внешние облачные адреса (с доменом) требуют SSL. Локальная база и
// внутренний адрес Render (хост без точки) работают без него.
const host = new URL(connectionString).hostname;
const useSsl = process.env.DATABASE_SSL
  ? process.env.DATABASE_SSL === 'true'
  : host.includes('.') && host !== '127.0.0.1';

export const pool = new pg.Pool({
  connectionString,
  ssl: useSsl ? { rejectUnauthorized: false } : false,
  max: 10,
});

export function query(text, params) {
  return pool.query(text, params);
}

/** Выполняет fn внутри транзакции; при ошибке делает ROLLBACK. */
export async function transaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function migrate() {
  const sql = await fs.readFile(path.join(__dirname, 'schema.sql'), 'utf8');
  await pool.query(sql);
}
