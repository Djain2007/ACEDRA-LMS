#!/usr/bin/env node
/**
 * Standalone production PostgreSQL migration runner (zero TypeScript/tsx dependency).
 * Ideal for running inside minimal Docker runner containers or CI PostgreSQL services.
 */
import fs from 'node:fs';
import path from 'node:path';
import { Pool } from 'pg';

const databaseUrl = process.env.DATABASE_URL?.trim();
if (!databaseUrl || (!databaseUrl.startsWith('postgres://') && !databaseUrl.startsWith('postgresql://'))) {
  console.error('Error: DATABASE_URL must be a valid postgres:// or postgresql:// connection string.');
  process.exit(1);
}

const drizzleDir = path.resolve(process.cwd(), 'drizzle');
if (!fs.existsSync(drizzleDir)) {
  console.error('Error: drizzle/ migrations directory not found.');
  process.exit(1);
}

const pool = new Pool({ connectionString: databaseUrl });

async function main() {
  const client = await pool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS _acedra_migrations (
        id serial PRIMARY KEY,
        filename text NOT NULL UNIQUE,
        applied_at timestamptz NOT NULL DEFAULT now()
      );
    `);

    const files = fs
      .readdirSync(drizzleDir)
      .filter((f) => f.endsWith('.sql'))
      .sort();

    const existing = await client.query('SELECT filename FROM _acedra_migrations');
    const appliedSet = new Set(existing.rows.map((r) => r.filename));
    const newlyApplied = [];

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
        await client.query('ROLLBACK;').catch(() => {});
        throw err;
      }
    }

    console.log(
      'Migrations applied:',
      newlyApplied.length > 0 ? newlyApplied.join(', ') : 'already up to date',
    );
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error('Standalone migration failed:', err);
  process.exit(1);
});
