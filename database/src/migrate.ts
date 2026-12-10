import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Pool } from 'pg';

const sqlDir = resolve(__dirname, '../../sql');

export async function runReviewedMigrations(connectionString: string): Promise<string[]> {
  const pool = new Pool({ connectionString });
  const applied: string[] = [];

  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);

    const files = readdirSync(sqlDir)
      .filter((f) => f.endsWith('.sql'))
      .sort();

    for (const file of files) {
      const existing = await pool.query<{ version: string }>(
        'SELECT version FROM schema_migrations WHERE version = $1',
        [file],
      );
      if (existing.rowCount && existing.rowCount > 0) {
        continue;
      }

      const sql = readFileSync(resolve(sqlDir, file), 'utf8');
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations (version) VALUES ($1)', [file]);
        await client.query('COMMIT');
        applied.push(file);
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    }
    return applied;
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) {
    console.error('DATABASE_URL environment variable is required to run migrations.');
    process.exit(1);
  }
  runReviewedMigrations(dbUrl)
    .then((applied) => {
      console.warn(
        applied.length > 0
          ? `[database] Applied migrations: ${applied.join(', ')}`
          : '[database] All reviewed migrations already applied.',
      );
    })
    .catch((err) => {
      console.error('[database] Migration failed:', err);
      process.exit(1);
    });
}
