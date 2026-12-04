import { beforeEach, describe, expect, it } from 'vitest';
import { initFreshTestDb, makeJsonRequest, extractSessionCookie } from './helpers';
import { POST as setupPost } from '@/app/api/v1/setup/route';
import { POST as instPost } from '@/app/api/v1/institutions/route';
import { POST as loginPost } from '@/app/api/v1/auth/login/route';
import { GET as usersGet, POST as usersPost } from '@/app/api/v1/users/route';
import { GET as userDetailGet } from '@/app/api/v1/users/[userId]/route';
import { PUT as brandingPut } from '@/app/api/v1/branding/route';
import { GET as orgUnitsGet } from '@/app/api/v1/org-units/route';

describe('Multi-Institution Tenant Isolation', () => {
  let platformAdminCookie = '';
  let instAId = '';
  let instBId = '';
  let instBAdminCookie = '';
  let instAStudentId = '';

  beforeEach(async () => {
    await initFreshTestDb();

    // Setup creates Institution A + Platform Super Admin
    const setupRes = await setupPost(
      makeJsonRequest('/api/v1/setup', 'POST', {
        institutionName: 'Alpha University',
        institutionSlug: 'alpha-u',
        institutionType: 'university',
        adminDisplayName: 'Platform Owner',
        adminEmail: 'platform@acedra.test',
        adminPassword: 'Password123!',
      }),
    );
    const setupJson = await setupRes.json();
    instAId = setupJson.institution.id;
    platformAdminCookie = extractSessionCookie(setupRes);

    // Create a student inside Institution A
    const stuRes = await usersPost(
      makeJsonRequest(
        '/api/v1/users',
        'POST',
        {
          displayName: 'Alpha Student',
          email: 'alpha.student@alpha.edu',
          password: 'Password123!',
          roleKey: 'student',
        },
        platformAdminCookie,
      ),
    );
    instAStudentId = (await stuRes.json()).user.id;

    // Provision Institution B with its own Institution Owner (non-platform user)
    const instBRes = await instPost(
      makeJsonRequest(
        '/api/v1/institutions',
        'POST',
        {
          name: 'Beta Corporate Academy',
          slug: 'beta-corp',
          institutionType: 'company',
          ownerEmail: 'admin@beta.corp',
          ownerDisplayName: 'Beta Owner',
          ownerPassword: 'BetaPassword123!',
        },
        platformAdminCookie,
      ),
    );
    expect(instBRes.status).toBe(201);
    instBId = (await instBRes.json()).institution.id;

    const loginB = await loginPost(
      makeJsonRequest('/api/v1/auth/login', 'POST', {
        email: 'admin@beta.corp',
        password: 'BetaPassword123!',
      }),
    );
    expect(loginB.status).toBe(200);
    instBAdminCookie = extractSessionCookie(loginB);
  });

  it('prevents Institution B admin from viewing or mutating Institution A data', async () => {
    // 1. Institution B admin cannot list Institution A users via query param
    const crossList = await usersGet(
      makeJsonRequest(`/api/v1/users?institutionId=${instAId}`, 'GET', undefined, instBAdminCookie),
    );
    expect(crossList.status).toBe(403);

    // 2. Institution B admin cannot view an individual Institution A user
    const crossUser = await userDetailGet(
      makeJsonRequest(`/api/v1/users/${instAStudentId}`, 'GET', undefined, instBAdminCookie),
      { params: Promise.resolve({ userId: instAStudentId }) },
    );
    expect(crossUser.status).toBe(403);

    // 3. Institution B admin cannot mutate Institution A branding
    const crossBrand = await brandingPut(
      makeJsonRequest(
        '/api/v1/branding',
        'PUT',
        { institutionId: instAId, primaryColor: '#FF0000' },
        instBAdminCookie,
      ),
    );
    expect(crossBrand.status).toBe(403);

    // 4. Institution B admin cannot read Institution A org units
    const crossOrg = await orgUnitsGet(
      makeJsonRequest(`/api/v1/org-units?institutionId=${instAId}`, 'GET', undefined, instBAdminCookie),
    );
    expect(crossOrg.status).toBe(403);

    // 5. Institution B admin CAN list their own Institution B users (and does not see Alpha Student)
    const ownList = await usersGet(
      makeJsonRequest(`/api/v1/users?institutionId=${instBId}`, 'GET', undefined, instBAdminCookie),
    );
    expect(ownList.status).toBe(200);
    const { users } = await ownList.json();
    expect(users.some((u: { email: string }) => u.email === 'alpha.student@alpha.edu')).toBe(false);
    expect(users.some((u: { email: string }) => u.email === 'admin@beta.corp')).toBe(true);
  });
});
