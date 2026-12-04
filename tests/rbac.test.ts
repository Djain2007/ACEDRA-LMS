import { beforeEach, describe, expect, it } from 'vitest';
import { initFreshTestDb, makeJsonRequest, extractSessionCookie } from './helpers';
import { POST as setupPost } from '@/app/api/v1/setup/route';
import { POST as registerPost } from '@/app/api/v1/auth/register/route';
import { GET as rolesGet, POST as rolesPost } from '@/app/api/v1/roles/route';
import { PATCH as rolePatch } from '@/app/api/v1/roles/[roleId]/route';
import { GET as usersGet, POST as usersPost } from '@/app/api/v1/users/route';

describe('RBAC, Custom Roles, Inheritance, and Server Enforcement', () => {
  let adminCookie = '';

  beforeEach(async () => {
    await initFreshTestDb();
    const setupRes = await setupPost(
      makeJsonRequest('/api/v1/setup', 'POST', {
        institutionName: 'RBAC Institute',
        institutionSlug: 'rbac-inst',
        institutionType: 'company',
        adminDisplayName: 'Owner',
        adminEmail: 'owner@rbac.io',
        adminPassword: 'OwnerPassword123!',
      }),
    );
    adminCookie = extractSessionCookie(setupRes);
  });

  it('denies student access to admin user directory and role creation', async () => {
    const stuRes = await registerPost(
      makeJsonRequest('/api/v1/auth/register', 'POST', {
        displayName: 'Bob Learner',
        email: 'bob@rbac.io',
        password: 'StudentPassword123!',
      }),
    );
    const studentCookie = extractSessionCookie(stuRes);

    const listUsersRes = await usersGet(makeJsonRequest('/api/v1/users', 'GET', undefined, studentCookie));
    expect(listUsersRes.status).toBe(403);

    const createRoleRes = await rolesPost(
      makeJsonRequest(
        '/api/v1/roles',
        'POST',
        { key: 'evil_admin', name: 'Evil', permissions: ['users.manage'] },
        studentCookie,
      ),
    );
    expect(createRoleRes.status).toBe(403);
  });

  it('supports custom role creation, duplication, inheritance, and prevents cycles', async () => {
    const listRes = await rolesGet(makeJsonRequest('/api/v1/roles', 'GET', undefined, adminCookie));
    expect(listRes.status).toBe(200);
    const { roles } = await listRes.json();
    expect(roles.length).toBeGreaterThanOrEqual(18);

    const graderRole = roles.find((r: { key: string }) => r.key === 'grader');
    expect(graderRole).toBeTruthy();

    // Duplicate grader role into a custom role
    const dupRes = await rolesPost(
      makeJsonRequest(
        '/api/v1/roles',
        'POST',
        {
          key: 'senior_grader',
          name: 'Senior Grader',
          tier: 'teaching',
          duplicateFromRoleId: graderRole.id,
        },
        adminCookie,
      ),
    );
    expect(dupRes.status).toBe(201);
    const { role: seniorGrader } = await dupRes.json();
    expect(seniorGrader.permissions).toContain('assignments.grade');

    // Create child role inheriting from seniorGrader
    const childRes = await rolesPost(
      makeJsonRequest(
        '/api/v1/roles',
        'POST',
        {
          key: 'lead_ta',
          name: 'Lead TA',
          tier: 'teaching',
          inheritsFromId: seniorGrader.id,
          permissions: ['discussions.moderate'],
        },
        adminCookie,
      ),
    );
    expect(childRes.status).toBe(201);
    const { role: leadTa } = await childRes.json();

    // Prevent circular inheritance (seniorGrader -> leadTa -> seniorGrader)
    const cycleRes = await rolePatch(
      makeJsonRequest(`/api/v1/roles/${seniorGrader.id}`, 'PATCH', { inheritsFromId: leadTa.id }, adminCookie),
      { params: Promise.resolve({ roleId: seniorGrader.id }) },
    );
    expect(cycleRes.status).toBe(400);

    // Admin can create a user with the custom role
    const newUserRes = await usersPost(
      makeJsonRequest(
        '/api/v1/users',
        'POST',
        {
          displayName: 'Lead TA User',
          email: 'ta@rbac.io',
          password: 'Password123!',
          roleId: leadTa.id,
        },
        adminCookie,
      ),
    );
    expect(newUserRes.status).toBe(201);
  });
});
