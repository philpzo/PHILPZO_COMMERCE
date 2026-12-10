import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from '../drizzle/schema.js';

export type PhilpzoDatabase = NodePgDatabase<typeof schema>;

export function createDatabasePool(connectionString: string): Pool {
  return new Pool({
    connectionString,
    max: 15,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
  });
}

export function createDrizzleClient(pool: Pool): PhilpzoDatabase {
  return drizzle(pool, { schema });
}

export async function checkDatabaseReadiness(pool: Pool): Promise<{
  ok: boolean;
  postgisVersion?: string;
  error?: string;
}> {
  try {
    const res = await pool.query<{ version: string }>('SELECT PostGIS_Lib_Version() AS version');
    return { ok: true, postgisVersion: res.rows[0]?.version ?? 'unknown' };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Database readiness check failed',
    };
  }
}
