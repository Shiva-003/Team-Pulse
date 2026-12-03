import { Pool, type QueryResult, type QueryResultRow } from 'pg';
import { config } from '../config';
import { logger } from '../logger';

// One schema per service, search_path keeps us in our own.
export const pool = new Pool({
  connectionString: config.DATABASE_URL,
  options: `-c search_path=${config.DB_SCHEMA},public`,
  max: 10,
  connectionTimeoutMillis: 3000,
});

pool.on('error', (err) => logger.error({ err }, 'Unexpected Postgres pool error'));

export function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params?: unknown[],
): Promise<QueryResult<T>> {
  return pool.query<T>(text, params);
}

export async function checkDb(): Promise<boolean> {
  try {
    await pool.query('SELECT 1');
    return true;
  } catch {
    return false;
  }
}

export function closePool(): Promise<void> {
  return pool.end();
}
