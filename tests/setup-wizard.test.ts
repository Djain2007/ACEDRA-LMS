import { beforeEach, describe, expect, it } from 'vitest';
import { initFreshTestDb, makeJsonRequest, extractSessionCookie } from './helpers';
import { GET as setupGet, POST as setupPost } from '@/app/api/v1/setup/route';
import { POST as instPost } from '@/app/api/v1/institutions/route';
import { GET as healthGet } from '@/app/api/v1/health/route';
import { GET as coursesGet } from '@/app/api/v1/courses/route';
import { GET as usersGet } from '@/app/api/v1/users/route';
import { GET as quizzesGet } from '@/app/api/v1/quizzes/route';
import { GET as modulesGet, PATCH as modulesPatch } from '@/app/api/v1/modules/route';
import { POST as demoResetPost } from '@/app/api/v1/admin/demo-reset/route';
import { POST as loginPost } from '@/app/api/v1/auth/login/route';
import { resetDbStateForTest } from '@/server/db';
import { ensureMigrated, resetMigrationCacheForTest } from '@/server/db/migrate';
import { seedDemoDatabase } from '@/server/db/demo-seed';
import { resetDemoData } from '@/server/db/reset-demo';

describe('Clean Setup Wizard, Single/Multi Mode, Modules & Dev Demo Reset', () => {
  beforeEach(async () => {
    await initFreshTestDb();
  });

  it('rejects weak passwords, rejects demo choice on /setup, and validates clean single-institution installation', async () => {
    const initialStatus = await (await setupGet()).json();
    expect(initialStatus.initialized).toBe(false);

    // Weak password rejected
    const weakRes = await setupPost(
      makeJsonRequest('/api/v1/setup', 'POST', {
        deploymentMode: 'single',
        institutionName: 'Clean Academy',
        institutionSlug: 'clean-academy',
        adminDisplayName: 'Owner',
        adminEmail: 'owner@clean.org',
        adminPassword: 'password123',
      }),
    );
    expect(weakRes.status).toBe(400);

    // Demo choice on /setup is strictly rejected
    const demoChoiceRes = await setupPost(
      makeJsonRequest('/api/v1/setup', 'POST', {
        deploymentMode: 'single',
        institutionName: 'Clean Academy',
        institutionSlug: 'clean-academy',
        adminDisplayName: 'Ada Owner',
        adminEmail: 'owner@clean.org',
        adminPassword: 'StrongPassword123!',
        installationChoice: 'demo',
      }),
    );
    expect(demoChoiceRes.status).toBe(400);

    // Valid clean single-institution setup with quizzes disabled
    const okRes = await setupPost(
      makeJsonRequest('/api/v1/setup', 'POST', {
        deploymentMode: 'single',
        institutionName: 'Clean Academy',
        shortName: 'CleanAcad',
        institutionSlug: 'clean-academy',
        institutionType: 'training_organization',
        hierarchyPreset: 'corporate',
        timezone: 'America/New_York',
        locale: 'en-US',
        currency: 'USD',
        adminDisplayName: 'Ada Owner',
        adminEmail: 'owner@clean.org',
        adminPassword: 'StrongPassword123!',
        selectedModules: ['courses', 'course_authoring', 'lesson_player', 'learning_progress', 'assignments'],
        branding: {
          primaryColor: '#0F172A',
          accentColor: '#10B981',
        },
      }),
    );
    expect(okRes.status).toBe(201);
    const body = await okRes.json();
    expect(body.institution.deploymentMode).toBe('single');

    const cookie = extractSessionCookie(okRes);

    // Verify clean state: zero courses, only 1 user (the administrator)
    const coursesRes = await coursesGet(makeJsonRequest('/api/v1/courses', 'GET', undefined, cookie));
    expect(coursesRes.status).toBe(200);
    expect((await coursesRes.json()).courses).toHaveLength(0);

    const usersRes = await usersGet(makeJsonRequest('/api/v1/users', 'GET', undefined, cookie));
    expect(usersRes.status).toBe(200);
    expect((await usersRes.json()).users).toHaveLength(1);

    // Verify health reports single mode + clean (not demo-seeded)
    const health = await (await healthGet()).json();
    expect(health.initialized).toBe(true);
    expect(health.mode).toBe('single');
    expect(health.isDemoSeeded).toBe(false);

    // Re-initialization must be rejected (409)
    const reinit = await setupPost(
      makeJsonRequest('/api/v1/setup', 'POST', {
        institutionName: 'Second Inst',
        institutionSlug: 'second-inst',
        adminDisplayName: 'Bad Actor',
        adminEmail: 'bad@test.org',
        adminPassword: 'StrongPassword123!',
      }),
    );
    expect(reinit.status).toBe(409);

    // Single mode forbids creating additional institutions
    const createSecond = await instPost(
      makeJsonRequest(
        '/api/v1/institutions',
        'POST',
        {
          name: 'Another Org',
          slug: 'another-org',
          ownerName: 'Other',
          ownerEmail: 'other@another.org',
          ownerPassword: 'StrongPassword123!',
        },
        cookie,
      ),
    );
    expect(createSecond.status).toBe(403);

    // Disabled module (quizzes) returns 403
    const blockedQuizzes = await quizzesGet(makeJsonRequest('/api/v1/quizzes', 'GET', undefined, cookie));
    expect(blockedQuizzes.status).toBe(403);

    // Admin can dynamically enable quizzes via /api/v1/modules
    const enableRes = await modulesPatch(
      makeJsonRequest('/api/v1/modules', 'PATCH', { action: 'toggle', moduleKey: 'quizzes', enabled: true }, cookie),
    );
    expect(enableRes.status).toBe(200);

    const allowedQuizzes = await quizzesGet(makeJsonRequest('/api/v1/quizzes', 'GET', undefined, cookie));
    expect(allowedQuizzes.status).toBe(200);

    const modsRes = await modulesGet(makeJsonRequest('/api/v1/modules', 'GET', undefined, cookie));
    expect(modsRes.status).toBe(200);
    const modsJson = await modsRes.json();
    expect(modsJson.modules.find((m: { key: string; enabled: boolean }) => m.key === 'quizzes')?.enabled).toBe(true);
  });

  it('supports dev-only demo seeding and safely resets demo data back to uninitialized', async () => {
    const seedRes = await seedDemoDatabase({ mode: 'multi' });
    expect(seedRes.skipped).toBe(false);
    expect(seedRes.institutions.map((i) => i.slug)).toContain('northbridge');
    expect(seedRes.institutions.map((i) => i.slug)).toContain('meridian');

    const healthBefore = await (await healthGet()).json();
    expect(healthBefore.isDemoSeeded).toBe(true);

    // Dry-run does not delete
    const dryRun = await resetDemoData({ confirmed: false, dryRun: true, createBackup: false });
    expect(dryRun.dryRun).toBe(true);
    expect(dryRun.removedInstitutions).toHaveLength(2);

    // Login as seeded platform super admin to verify API reset
    const loginRes = await loginPost(
      makeJsonRequest('/api/v1/auth/login', 'POST', {
        email: 'admin@northbridge.demo',
        password: 'AcedraDemo123!',
      }),
    );
    expect(loginRes.status).toBe(200);
    const cookie = extractSessionCookie(loginRes);

    // Wrong confirmation phrase fails
    const badReset = await demoResetPost(
      makeJsonRequest('/api/v1/admin/demo-reset', 'POST', { confirmPhrase: 'WRONG' }, cookie),
    );
    expect(badReset.status).toBe(400);

    // Correct reset clears demo institutions & resets setupRequired=true
    const resetRes = await demoResetPost(
      makeJsonRequest('/api/v1/admin/demo-reset', 'POST', { confirmPhrase: 'RESET DEMO DATA' }, cookie),
    );
    expect(resetRes.status).toBe(200);
    const resetJson = await resetRes.json();
    expect(resetJson.setupRequired).toBe(true);
    expect(resetJson.removedInstitutions).toHaveLength(2);

    const statusAfter = await (await setupGet()).json();
    expect(statusAfter.initialized).toBe(false);
    expect(statusAfter.isDemoSeeded).toBe(false);
  });

  it('serializes concurrent ensureMigrated calls on a cold database without duplicate-key errors', async () => {
    resetMigrationCacheForTest();
    await resetDbStateForTest();
    await expect(Promise.all([ensureMigrated(), ensureMigrated(), ensureMigrated()])).resolves.toBeDefined();
  });
});
