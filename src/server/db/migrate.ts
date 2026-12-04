import fs from 'node:fs';
import path from 'node:path';
import { execRawSql, getDbState, queryRawSql, resolveDatabaseUrl } from './index';

const globalForMigrate = globalThis as unknown as {
  __acedraMigratedUrl?: string;
  __acedraMigrationPromise?: Promise<string[]>;
};

export function resetMigrationCacheForTest(): void {
  globalForMigrate.__acedraMigratedUrl = undefined;
  globalForMigrate.__acedraMigrationPromise = undefined;
}

async function applyPendingMigrations(url: string): Promise<string[]> {
  await execRawSql(`
    CREATE TABLE IF NOT EXISTS _acedra_migrations (
      id serial PRIMARY KEY,
      filename text NOT NULL UNIQUE,
      applied_at timestamptz NOT NULL DEFAULT now()
    );
  `);

  const drizzleDir = path.resolve(process.cwd(), 'drizzle');
  if (!fs.existsSync(drizzleDir)) {
    globalForMigrate.__acedraMigratedUrl = url;
    return [];
  }

  const files = fs
    .readdirSync(drizzleDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const existing = await queryRawSql<{ filename: string }>('SELECT filename FROM _acedra_migrations');
  const appliedSet = new Set(existing.map((r) => r.filename));

  const newlyApplied: string[] = [];
  const state = getDbState();

  if (state.driver === 'pg' && state.pgPool) {
    const client = await state.pgPool.connect();
    try {
      for (const file of files) {
        if (appliedSet.has(file)) continue;
        const sqlText = fs.readFileSync(path.join(drizzleDir, file), 'utf8');
        await client.query('BEGIN;');
        try {
          await client.query(sqlText);
          await client.query(
            'INSERT INTO _acedra_migrations (filename) VALUES ($1) ON CONFLICT (filename) DO NOTHING;',
            [file],
          );
          await client.query('COMMIT;');
          newlyApplied.push(file);
        } catch (err) {
          try {
            await client.query('ROLLBACK;');
          } catch {
            // Ignore rollback failure so original error propagates
          }
          throw err;
        }
      }
    } finally {
      client.release();
    }
  } else {
    for (const file of files) {
      if (appliedSet.has(file)) continue;
      const sqlText = fs.readFileSync(path.join(drizzleDir, file), 'utf8');
      await execRawSql('BEGIN;');
      try {
        await execRawSql(sqlText);
        const escaped = file.replace(/'/g, "''");
        await execRawSql(
          `INSERT INTO _acedra_migrations (filename) VALUES ('${escaped}') ON CONFLICT (filename) DO NOTHING;`,
        );
        await execRawSql('COMMIT;');
        newlyApplied.push(file);
      } catch (err) {
        try {
          await execRawSql('ROLLBACK;');
        } catch {
          // Ignore rollback failure so original error propagates
        }
        throw err;
      }
    }
  }

  globalForMigrate.__acedraMigratedUrl = url;
  return newlyApplied;
}

export async function runMigrations(): Promise<string[]> {
  const url = resolveDatabaseUrl();

  if (globalForMigrate.__acedraMigrationPromise) {
    return globalForMigrate.__acedraMigrationPromise;
  }

  const promise = applyPendingMigrations(url).finally(() => {
    globalForMigrate.__acedraMigrationPromise = undefined;
  });
  globalForMigrate.__acedraMigrationPromise = promise;
  return promise;
}

export async function ensureMigrated(): Promise<void> {
  const url = resolveDatabaseUrl();
  if (globalForMigrate.__acedraMigratedUrl === url) return;
  await runMigrations();
}

// Allow CLI execution: tsx src/server/db/migrate.ts
if (typeof require !== 'undefined' && require.main === module) {
  runMigrations()
    .then((applied) => {
      console.log('Migrations applied:', applied.length > 0 ? applied.join(', ') : 'already up to date');
      process.exit(0);
    })
    .catch((err) => {
      console.error('Migration failed:', err);
      process.exit(1);
    });
}
