import fs from 'node:fs';
import path from 'node:path';
import { eq, inArray, isNotNull, or } from 'drizzle-orm';
import { getDb, resolveDatabaseUrl } from './index';
import { runMigrations } from './migrate';
import {
  auditLogs,
  courses,
  installationConfig,
  institutions,
  issuedCertificates,
  roleAssignments,
  sessions,
  users,
} from './schema';
import { invalidateInstallationCache, invalidateInstitutionCache } from '@/server/auth/tenancy';
import { invalidateRbacCache } from '@/server/auth/rbac';
import { cacheClearAll } from '@/server/cache';

export interface ResetDemoResult {
  dryRun: boolean;
  backupPath: string | null;
  removedInstitutions: Array<{ id: string; name: string; slug: string; reason: string }>;
  preservedInstitutions: Array<{ id: string; name: string; slug: string }>;
  remainingInstitutions: Array<{ id: string; name: string; slug: string }>;
  setupRequired: boolean;
}

const LEGACY_NORTHBRIDGE_EMAILS = new Set([
  'admin@northbridge.demo',
  'instructor@northbridge.demo',
  'student@northbridge.demo',
]);

/**
 * Multi-table composite fingerprint for pre-tag legacy demo institutions.
 * Never deletes based on institution name or email domain alone.
 */
async function matchesLegacyDemoFingerprint(
  db: ReturnType<typeof getDb>,
  inst: { id: string; name: string; slug: string; isDemoData: boolean; demoSeedTag: string | null },
): Promise<string | null> {
  if (inst.isDemoData || inst.demoSeedTag !== null) {
    return 'tagged-demo';
  }

  const [instUsers, instCourses, instCerts] = await Promise.all([
    db
      .select({ email: users.email, displayName: users.displayName })
      .from(users)
      .where(eq(users.institutionId, inst.id)),
    db
      .select({ code: courses.code, title: courses.title })
      .from(courses)
      .where(eq(courses.institutionId, inst.id)),
    db
      .select({ verificationCode: issuedCertificates.verificationCode })
      .from(issuedCertificates)
      .where(eq(issuedCertificates.institutionId, inst.id)),
  ]);

  if (
    inst.slug === 'northbridge' &&
    inst.name === 'Northbridge University' &&
    instUsers.length > 0 &&
    instUsers.every((u) => LEGACY_NORTHBRIDGE_EMAILS.has(u.email.toLowerCase())) &&
    instCourses.some((c) => c.code === 'CS-301' && c.title === 'Distributed Systems & Fault Tolerance') &&
    instCerts.some((c) => c.verificationCode === 'ACD-NB-CS301-2026')
  ) {
    return 'legacy-northbridge-fingerprint';
  }

  if (
    inst.slug === 'meridian' &&
    inst.name === 'Meridian Enterprise Academy' &&
    instUsers.length === 1 &&
    instUsers[0]!.email.toLowerCase() === 'admin@meridian.demo' &&
    instUsers[0]!.displayName === 'Jordan Blake' &&
    instCourses.length === 0
  ) {
    return 'legacy-meridian-fingerprint';
  }

  return null;
}

function backupLocalPgliteIfPresent(): string | null {
  const url = resolveDatabaseUrl();
  if (!url.startsWith('pglite://') || url === 'pglite://memory') {
    return null;
  }
  const rawPath = url.replace(/^pglite:\/\//, '');
  const resolved = path.isAbsolute(rawPath) ? rawPath : path.resolve(process.cwd(), rawPath);
  if (!fs.existsSync(resolved)) {
    return null;
  }
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupDir = path.resolve(process.cwd(), 'backups', `pre-reset-demo-${stamp}`);
  fs.mkdirSync(path.dirname(backupDir), { recursive: true });
  fs.cpSync(resolved, backupDir, { recursive: true });
  return backupDir;
}

/**
 * Safely removes only explicitly demo-tagged institutions or exact legacy demo fingerprints
 * without ever deleting real administrator-created institutional data.
 * Refuses execution in NODE_ENV=production.
 */
export async function resetDemoData(options?: {
  confirmed?: boolean;
  dryRun?: boolean;
  createBackup?: boolean;
}): Promise<ResetDemoResult> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Demo reset is disabled in production environments.');
  }

  const dryRun = options?.dryRun ?? !(options?.confirmed ?? true);

  await runMigrations();
  const db = getDb();

  const allInsts = await db
    .select({
      id: institutions.id,
      name: institutions.name,
      slug: institutions.slug,
      isDemoData: institutions.isDemoData,
      demoSeedTag: institutions.demoSeedTag,
    })
    .from(institutions);

  const matchedDemo: Array<{ id: string; name: string; slug: string; reason: string }> = [];
  const preserved: Array<{ id: string; name: string; slug: string }> = [];

  for (const inst of allInsts) {
    const reason = await matchesLegacyDemoFingerprint(db, inst);
    if (reason) {
      matchedDemo.push({ id: inst.id, name: inst.name, slug: inst.slug, reason });
    } else {
      preserved.push({ id: inst.id, name: inst.name, slug: inst.slug });
    }
  }

  if (dryRun) {
    return {
      dryRun: true,
      backupPath: null,
      removedInstitutions: matchedDemo,
      preservedInstitutions: preserved,
      remainingInstitutions: preserved,
      setupRequired: preserved.length === 0,
    };
  }

  let backupPath: string | null = null;
  if (matchedDemo.length > 0 && options?.createBackup !== false) {
    backupPath = backupLocalPgliteIfPresent();
  }

  const demoIds = matchedDemo.map((i) => i.id);

  if (demoIds.length > 0) {
    const demoUsers = await db
      .select({ id: users.id })
      .from(users)
      .where(inArray(users.institutionId, demoIds));
    const demoUserIds = demoUsers.map((u) => u.id);

    if (demoUserIds.length > 0) {
      await db.delete(sessions).where(inArray(sessions.userId, demoUserIds));
      await db.delete(roleAssignments).where(inArray(roleAssignments.userId, demoUserIds));
    }

    await db.delete(auditLogs).where(inArray(auditLogs.institutionId, demoIds));
    await db.delete(institutions).where(inArray(institutions.id, demoIds));
  }

  const remaining = await db
    .select({ id: institutions.id, name: institutions.name, slug: institutions.slug })
    .from(institutions);

  if (remaining.length === 0) {
    await db.delete(installationConfig);
  } else {
    await db
      .update(installationConfig)
      .set({
        isDemoSeeded: false,
        demoSeedTag: null,
        primaryInstitutionId: remaining[0]!.id,
        updatedAt: new Date(),
      })
      .where(eq(installationConfig.id, 'singleton'));
  }

  // Also ensure any orphan flagged institutions query stays clean
  await db
    .select({ id: institutions.id })
    .from(institutions)
    .where(or(eq(institutions.isDemoData, true), isNotNull(institutions.demoSeedTag)))
    .limit(1);

  invalidateInstallationCache();
  invalidateInstitutionCache();
  invalidateRbacCache();
  cacheClearAll();

  return {
    dryRun: false,
    backupPath,
    removedInstitutions: matchedDemo,
    preservedInstitutions: preserved,
    remainingInstitutions: remaining,
    setupRequired: remaining.length === 0,
  };
}

const isCli =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1]?.replace(/\\/g, '/').endsWith('reset-demo.ts');

if (isCli) {
  const confirmed = process.argv.includes('--confirm');
  const dryRun = !confirmed || process.argv.includes('--dry-run');

  resetDemoData({ confirmed, dryRun, createBackup: true })
    .then((res) => {
      if (res.dryRun) {
        console.log('DRY RUN — No database records were modified.');
        console.log(`Detected ${res.removedInstitutions.length} demo institution(s) eligible for safe removal:`);
        for (const inst of res.removedInstitutions) {
          console.log(`  - ${inst.name} (${inst.slug}) [${inst.reason}]`);
        }
        console.log(`Preserved ${res.preservedInstitutions.length} non-demo institution(s):`);
        for (const inst of res.preservedInstitutions) {
          console.log(`  - ${inst.name} (${inst.slug})`);
        }
        if (res.removedInstitutions.length > 0) {
          console.log('\nTo back up the database and remove detected demo records, run:');
          console.log('  npm run db:reset-demo -- --confirm');
        }
        process.exit(0);
      }

      if (res.backupPath) {
        console.log(`Backup created at: ${res.backupPath}`);
      }
      console.log(`Removed ${res.removedInstitutions.length} demo institution(s).`);
      for (const inst of res.removedInstitutions) {
        console.log(`  - ${inst.name} (${inst.slug}) [${inst.reason}]`);
      }
      console.log(
        res.setupRequired
          ? 'Installation cleared: /setup wizard is now ready for a fresh institution.'
          : `${res.remainingInstitutions.length} non-demo institution(s) preserved.`,
      );
      process.exit(0);
    })
    .catch((err) => {
      console.error('Demo reset failed:', err);
      process.exit(1);
    });
}
