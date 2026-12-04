import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import { drizzle as drizzlePg, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema';

export type AcedraDatabase = NodePgDatabase<typeof schema>;

interface DbState {
  db: AcedraDatabase;
  pgliteClient?: PGlite;
  pgPool?: Pool;
  driver: 'pglite' | 'pg';
  url: string;
}

const globalForDb = globalThis as unknown as {
  __acedraDbState?: DbState;
};

export function resolveDatabaseUrl(): string {
  const configured = process.env.DATABASE_URL?.trim();
  if (configured) return configured;

  if (
    process.env.NODE_ENV === 'production' &&
    process.env.ACEDRA_ALLOW_PGLITE_IN_PROD !== 'true' &&
    process.env.NEXT_PHASE !== 'phase-production-build'
  ) {
    throw new Error(
      'Production DATABASE_URL is missing. Set DATABASE_URL=postgres://... (or explicitly set ACEDRA_ALLOW_PGLITE_IN_PROD=true for single-node embedded PostgreSQL).',
    );
  }
  return 'pglite://./.data/pglite';
}

export function getDbState(): DbState {
  const url = resolveDatabaseUrl();
  if (globalForDb.__acedraDbState && globalForDb.__acedraDbState.url === url) {
    return globalForDb.__acedraDbState;
  }

  if (url.startsWith('postgres://') || url.startsWith('postgresql://')) {
    const pgPool = new Pool({ connectionString: url });
    const db = drizzlePg(pgPool, { schema });
    const state: DbState = { db, pgPool, driver: 'pg', url };
    globalForDb.__acedraDbState = state;
    return state;
  }

  if (
    process.env.NODE_ENV === 'production' &&
    process.env.ACEDRA_ALLOW_PGLITE_IN_PROD !== 'true' &&
    process.env.NEXT_PHASE !== 'phase-production-build'
  ) {
    throw new Error(
      'Refusing to run production with PGlite without ACEDRA_ALLOW_PGLITE_IN_PROD=true. Configure a PostgreSQL DATABASE_URL.',
    );
  }

  let dataDir: string | undefined;
  if (url === 'pglite://memory' || url === 'memory://') {
    dataDir = 'memory://';
  } else {
    const rawPath = url.replace(/^pglite:\/\//, '');
    const resolved = path.isAbsolute(rawPath) ? rawPath : path.resolve(process.cwd(), rawPath);
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
    dataDir = resolved;
  }

  const pgliteClient = new PGlite(dataDir);
  const db = drizzlePglite(pgliteClient, { schema }) as unknown as AcedraDatabase;
  const state: DbState = { db, pgliteClient, driver: 'pglite', url };
  globalForDb.__acedraDbState = state;
  return state;
}

export function getDb(): AcedraDatabase {
  return getDbState().db;
}

export async function execRawSql(sqlText: string): Promise<void> {
  const state = getDbState();
  if (state.driver === 'pglite' && state.pgliteClient) {
    await state.pgliteClient.exec(sqlText);
    return;
  }
  if (state.pgPool) {
    await state.pgPool.query(sqlText);
  }
}

export async function queryRawSql<T = Record<string, unknown>>(
  sqlText: string,
  params: unknown[] = [],
): Promise<T[]> {
  const state = getDbState();
  if (state.driver === 'pglite' && state.pgliteClient) {
    const res = await state.pgliteClient.query<T>(sqlText, params);
    return res.rows;
  }
  if (state.pgPool) {
    const res = await state.pgPool.query(sqlText, params);
    return res.rows as T[];
  }
  return [];
}

export async function resetDbStateForTest(): Promise<void> {
  const state = globalForDb.__acedraDbState;
  if (!state) return;
  if (state.pgliteClient) {
    await state.pgliteClient.close();
  }
  if (state.pgPool) {
    await state.pgPool.end();
  }
  globalForDb.__acedraDbState = undefined;
}
