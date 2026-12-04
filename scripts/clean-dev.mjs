#!/usr/bin/env node
/**
 * Clean development database reset for local PGlite environments.
 * - Refuses to run when NODE_ENV=production
 * - Requires --confirm before deleting ./.data/pglite
 * - Automatically backs up ./.data/pglite to ./backups/ before reset
 * - Re-applies database migrations so /setup starts completely clean
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

if (process.env.NODE_ENV === 'production') {
  console.error('Refusing to run clean-dev reset in production (NODE_ENV=production).');
  process.exit(1);
}

const root = process.cwd();
const dbUrl = process.env.DATABASE_URL?.trim() || 'pglite://./.data/pglite';
if (dbUrl.startsWith('postgres://') || dbUrl.startsWith('postgresql://')) {
  console.error(
    'DATABASE_URL points to an external PostgreSQL database.\n' +
      'For safety, clean-dev does not drop external PostgreSQL databases automatically.\n' +
      'To reset an external PostgreSQL dev database manually, drop/recreate the database and run: npm run db:migrate',
  );
  process.exit(1);
}

const rawPath = dbUrl.replace(/^pglite:\/\//, '');
const pgliteDir = path.isAbsolute(rawPath) ? rawPath : path.resolve(root, rawPath);
const confirmed = process.argv.includes('--confirm');

if (!confirmed) {
  console.log('DRY RUN — Clean development reset did not modify any files.');
  console.log(`Target local PGlite directory: ${pgliteDir}`);
  console.log('To back up this directory and initialize a fresh empty database, run:');
  console.log('  npm run db:clean-dev -- --confirm');
  process.exit(0);
}

if (fs.existsSync(pgliteDir)) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupDir = path.resolve(root, 'backups', `clean-dev-${stamp}`);
  fs.mkdirSync(path.dirname(backupDir), { recursive: true });
  fs.cpSync(pgliteDir, backupDir, { recursive: true });
  console.log(`Backup created at: ${backupDir}`);
  fs.rmSync(pgliteDir, { recursive: true, force: true });
  console.log(`Removed local PGlite directory: ${pgliteDir}`);
} else {
  console.log('No existing local PGlite directory found; initializing fresh database.');
}

const npmBin = process.platform === 'win32' ? 'npm.cmd' : 'npm';
execFileSync(npmBin, ['run', 'db:migrate'], { stdio: 'inherit', cwd: root, shell: process.platform === 'win32' });
console.log('Clean empty database is ready. Start the app and visit /setup to configure your organization.');
