import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { resetDbStateForTest } from '@/server/db';
import { resetMigrationCacheForTest, runMigrations } from '@/server/db/migrate';
import { clearRateLimitsForTest } from '@/server/auth/session';
import { invalidateInstallationCache, invalidateInstitutionCache } from '@/server/auth/tenancy';
import { invalidateRbacCache } from '@/server/auth/rbac';
import { cacheClearAll } from '@/server/cache';

let testUploadDir: string | null = null;
let exitHookRegistered = false;

function ensureIsolatedTestStorageDir(): string {
  if (!testUploadDir) {
    testUploadDir = path.join(os.tmpdir(), `acedra-test-uploads-${process.pid}-${Date.now()}`);
    fs.mkdirSync(testUploadDir, { recursive: true });
  }
  if (!exitHookRegistered) {
    exitHookRegistered = true;
    process.once('exit', () => {
      if (testUploadDir) {
        try {
          fs.rmSync(testUploadDir, { recursive: true, force: true });
        } catch {
          // Best-effort cleanup on process exit
        }
      }
    });
  }
  return testUploadDir;
}

export async function initFreshTestDb() {
  process.env.DATABASE_URL = 'pglite://memory';
  process.env.ACEDRA_MODE = 'multi';
  process.env.ACEDRA_ENCRYPTION_KEY = 'test-encryption-key-32-bytes-long!';
  process.env.ACEDRA_EMAIL_WEBHOOK_SECRET = 'test-webhook-secret-value';
  process.env.ACEDRA_STORAGE_DRIVER = 'local';
  process.env.ACEDRA_STORAGE_LOCAL_PATH = ensureIsolatedTestStorageDir();
  clearRateLimitsForTest();
  cacheClearAll();
  invalidateInstallationCache();
  invalidateInstitutionCache();
  invalidateRbacCache();
  resetMigrationCacheForTest();
  await resetDbStateForTest();
  await runMigrations();
}

export function makeJsonRequest(
  url: string,
  method: string,
  body?: unknown,
  cookieHeader?: string,
  extraHeaders?: Record<string, string>,
): NextRequest {
  const headers = new Headers({
    'content-type': 'application/json',
    host: 'localhost:3000',
    ...(cookieHeader ? { cookie: cookieHeader } : {}),
    ...(extraHeaders ?? {}),
  });
  return new NextRequest(new URL(url, 'http://localhost:3000'), {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

export function extractSessionCookie(res: Response): string {
  const setCookie = res.headers.get('set-cookie');
  if (!setCookie) return '';
  return setCookie.split(';')[0] ?? '';
}
