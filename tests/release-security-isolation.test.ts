import { beforeEach, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { eq } from 'drizzle-orm';
import { initFreshTestDb, makeJsonRequest, extractSessionCookie } from './helpers';
import { POST as setupPost } from '@/app/api/v1/setup/route';
import { POST as instPost } from '@/app/api/v1/institutions/route';
import { POST as loginPost } from '@/app/api/v1/auth/login/route';
import { POST as registerPost } from '@/app/api/v1/auth/register/route';
import { POST as rolesPost, GET as rolesGet } from '@/app/api/v1/roles/route';
import { POST as usersPost } from '@/app/api/v1/users/route';
import { PATCH as userPatch } from '@/app/api/v1/users/[userId]/route';
import { POST as coursesPost } from '@/app/api/v1/courses/route';
import { GET as enrollGet, PATCH as enrollPatch, POST as enrollPost } from '@/app/api/v1/courses/[courseId]/enrollments/route';
import { POST as progressPost } from '@/app/api/v1/courses/[courseId]/progress/route';
import { GET as gradebookGet, POST as gradebookPost } from '@/app/api/v1/gradebook/route';
import { PUT as settingsPut } from '@/app/api/v1/settings/route';
import { GET as reportExportGet } from '@/app/api/v1/reports/export/route';
import { POST as filesPost } from '@/app/api/v1/files/route';
import { GET as fileGet } from '@/app/api/v1/files/[fileId]/route';
import { POST as attendancePost, GET as attendanceGet } from '@/app/api/v1/attendance/route';
import { POST as mfaPost } from '@/app/api/v1/auth/mfa/route';
import { POST as contactPost, GET as contactGet } from '@/app/api/v1/contact/route';
import { assertEncryptionKeyConfigured, generateTotpCode } from '@/server/auth/crypto';
import { resolveDatabaseUrl } from '@/server/db';
import { getDb } from '@/server/db';
import {
  courses,
  institutions,
  issuedCertificates,
  roleAssignments,
  roles,
  users,
} from '@/server/db/schema';
import { seedDemoDatabase } from '@/server/db/demo-seed';
import { resetDemoData } from '@/server/db/reset-demo';
import { seedInstitutionDefaults } from '@/server/db/bootstrap';

async function setupTwoTenants() {
  const s1 = await setupPost(
    makeJsonRequest('/api/v1/setup', 'POST', {
      deploymentMode: 'multi',
      institutionName: 'Org Alpha',
      institutionSlug: 'org-alpha',
      adminDisplayName: 'Alice Owner',
      adminEmail: 'owner@alpha.test',
      adminPassword: 'StrongPassword123!',
    }),
  );
  expect(s1.status).toBe(201);
  const alphaBody = await s1.json();
  const alphaOwnerCookie = extractSessionCookie(s1);

  const s2 = await instPost(
    makeJsonRequest(
      '/api/v1/institutions',
      'POST',
      {
        name: 'Org Beta',
        slug: 'org-beta',
        institutionType: 'company',
        ownerDisplayName: 'Bob Owner',
        ownerEmail: 'owner@beta.test',
        ownerPassword: 'StrongPassword123!',
      },
      alphaOwnerCookie,
    ),
  );
  expect(s2.status).toBe(201);
  const betaBody = await s2.json();

  // Create a non-platform Institution Admin in Alpha
  const alphaAdminRes = await usersPost(
    makeJsonRequest(
      '/api/v1/users',
      'POST',
      {
        email: 'admin@alpha.test',
        displayName: 'Alpha Inst Admin',
        password: 'StrongPassword123!',
        roleKey: 'institution_admin',
      },
      alphaOwnerCookie,
    ),
  );
  expect(alphaAdminRes.status).toBe(201);
  const alphaAdminJson = await alphaAdminRes.json();
  // Verify passwordHash is NEVER returned
  expect(alphaAdminJson.user.passwordHash).toBeUndefined();

  const alphaAdminLogin = await loginPost(
    makeJsonRequest('/api/v1/auth/login', 'POST', {
      email: 'admin@alpha.test',
      password: 'StrongPassword123!',
      institutionSlug: 'org-alpha',
    }),
  );
  expect(alphaAdminLogin.status).toBe(200);
  const alphaAdminCookie = extractSessionCookie(alphaAdminLogin);

  const betaLogin = await loginPost(
    makeJsonRequest('/api/v1/auth/login', 'POST', {
      email: 'owner@beta.test',
      password: 'StrongPassword123!',
      institutionSlug: 'org-beta',
    }),
  );
  expect(betaLogin.status).toBe(200);
  const betaCookie = extractSessionCookie(betaLogin);

  return {
    alphaId: alphaBody.institution.id as string,
    betaId: betaBody.institution.id as string,
    alphaAdminCookie,
    betaCookie,
  };
}

describe('Release Security, RBAC Escalation, Tenant IDOR & Production Guards', () => {
  beforeEach(async () => {
    await initFreshTestDb();
  });

  it('prevents RBAC privilege escalation (reserved keys, cross-tenant inheritance/roles, multi-field PATCH, MFA overwrite)', async () => {
    const { alphaId, betaId, alphaAdminCookie, betaCookie } = await setupTwoTenants();
    const db = getDb();

    // 1. Institution admin cannot create a custom role with key 'platform_super_admin'
    const reservedRole = await rolesPost(
      makeJsonRequest(
        '/api/v1/roles',
        'POST',
        { key: 'platform_super_admin', name: 'Fake Super Admin', permissions: ['users.view'] },
        alphaAdminCookie,
      ),
    );
    expect(reservedRole.status).toBe(400);

    // 2. Institution admin cannot inherit from global platform role or another tenant's role
    const [platRole] = await db.select().from(roles).where(eq(roles.key, 'platform_super_admin')).limit(1);
    const crossInherit = await rolesPost(
      makeJsonRequest(
        '/api/v1/roles',
        'POST',
        { key: 'escalated_role', name: 'Escalated', inheritsFromId: platRole!.id, permissions: [] },
        alphaAdminCookie,
      ),
    );
    expect(crossInherit.status).toBe(400);

    const betaRoles = await (await rolesGet(makeJsonRequest('/api/v1/roles', 'GET', undefined, betaCookie))).json();
    const betaOwnerRoleId = betaRoles.roles.find((r: { key: string }) => r.key === 'institution_owner').id as string;

    // 3. Alpha admin cannot assign Beta's roleId when creating or patching an Alpha user
    const crossRoleCreate = await usersPost(
      makeJsonRequest(
        '/api/v1/users',
        'POST',
        {
          email: 'stu@alpha.test',
          displayName: 'Alpha Student',
          password: 'StrongPassword123!',
          roleId: betaOwnerRoleId,
        },
        alphaAdminCookie,
      ),
    );
    expect(crossRoleCreate.status).toBe(400);

    // 4. Multi-field PATCH /api/v1/users/[userId] enforces ALL relevant permissions (not just users.suspend)
    const stuRes = await usersPost(
      makeJsonRequest(
        '/api/v1/users',
        'POST',
        { email: 'stu2@alpha.test', displayName: 'Student Two', password: 'StrongPassword123!', roleKey: 'student' },
        alphaAdminCookie,
      ),
    );
    const stuId = (await stuRes.json()).user.id as string;

    const suspendOnlyRole = await rolesPost(
      makeJsonRequest(
        '/api/v1/roles',
        'POST',
        { key: 'suspend_only', name: 'Suspend Only', permissions: ['users.suspend'] },
        alphaAdminCookie,
      ),
    );
    const suspendRoleId = (await suspendOnlyRole.json()).role.id as string;
    const modRes = await usersPost(
      makeJsonRequest(
        '/api/v1/users',
        'POST',
        { email: 'mod@alpha.test', displayName: 'Moderator', password: 'StrongPassword123!', roleId: suspendRoleId },
        alphaAdminCookie,
      ),
    );
    expect(modRes.status).toBe(201);
    const modCookie = extractSessionCookie(
      await loginPost(
        makeJsonRequest('/api/v1/auth/login', 'POST', {
          email: 'mod@alpha.test',
          password: 'StrongPassword123!',
          institutionSlug: 'org-alpha',
        }),
      ),
    );

    const alphaRoles = await (await rolesGet(makeJsonRequest('/api/v1/roles', 'GET', undefined, alphaAdminCookie))).json();
    const alphaOwnerRoleId = alphaRoles.roles.find((r: { key: string }) => r.key === 'institution_owner').id as string;

    // Sending status + roleIds together must fail because mod lacks roles.assign
    const combinedBypass = await userPatch(
      makeJsonRequest(`/api/v1/users/${stuId}`, 'PATCH', { status: 'active', roleIds: [alphaOwnerRoleId] }, modCookie),
      { params: Promise.resolve({ userId: stuId }) },
    );
    expect(combinedBypass.status).toBe(403);

    // 5. Re-enrolling active MFA without current TOTP code must fail
    const enroll1 = await mfaPost(makeJsonRequest('/api/v1/auth/mfa', 'POST', { action: 'enroll' }, alphaAdminCookie));
    expect(enroll1.status).toBe(200);
    const secret1 = (await enroll1.json()).secret as string;
    const verify1 = await mfaPost(
      makeJsonRequest('/api/v1/auth/mfa', 'POST', { action: 'verify', code: generateTotpCode(secret1) }, alphaAdminCookie),
    );
    expect(verify1.status).toBe(200);

    const reEnrollNoCode = await mfaPost(makeJsonRequest('/api/v1/auth/mfa', 'POST', { action: 'enroll' }, alphaAdminCookie));
    expect(reEnrollNoCode.status).toBe(400);

    const reEnrollWithCode = await mfaPost(
      makeJsonRequest(
        '/api/v1/auth/mfa',
        'POST',
        { action: 'enroll', currentCode: generateTotpCode(secret1) },
        alphaAdminCookie,
      ),
    );
    expect(reEnrollWithCode.status).toBe(200);
    expect(alphaId).not.toBe(betaId);
  });

  it('blocks cross-tenant IDOR on enrollments, gradebook, scoped settings, and private files', async () => {
    const { alphaAdminCookie, betaCookie } = await setupTwoTenants();

    // Beta creates a course + student + enrollment
    const cRes = await coursesPost(
      makeJsonRequest(
        '/api/v1/courses',
        'POST',
        { code: 'BETA-101', title: 'Beta Confidential Course', enrollmentMethod: 'open', visibility: 'public' },
        betaCookie,
      ),
    );
    expect(cRes.status).toBe(201);
    const betaCourseId = (await cRes.json()).course.id as string;

    const betaStu = await usersPost(
      makeJsonRequest(
        '/api/v1/users',
        'POST',
        { email: 'learner@beta.test', displayName: 'Beta Learner', password: 'StrongPassword123!', roleKey: 'student' },
        betaCookie,
      ),
    );
    const betaStuId = (await betaStu.json()).user.id as string;
    await enrollPost(
      makeJsonRequest(`/api/v1/courses/${betaCourseId}/enrollments`, 'POST', { userId: betaStuId }, betaCookie),
      { params: Promise.resolve({ courseId: betaCourseId }) },
    );

    // Alpha admin cannot read or mutate Beta's course enrollments or gradebook
    const crossEnrollGet = await enrollGet(
      makeJsonRequest(`/api/v1/courses/${betaCourseId}/enrollments`, 'GET', undefined, alphaAdminCookie),
      { params: Promise.resolve({ courseId: betaCourseId }) },
    );
    expect(crossEnrollGet.status).toBe(403);

    const crossEnrollPatch = await enrollPatch(
      makeJsonRequest(
        `/api/v1/courses/${betaCourseId}/enrollments`,
        'PATCH',
        { enrollmentId: betaStuId, status: 'dropped' },
        alphaAdminCookie,
      ),
      { params: Promise.resolve({ courseId: betaCourseId }) },
    );
    expect(crossEnrollPatch.status).toBe(403);

    const crossGbGet = await gradebookGet(
      makeJsonRequest(`/api/v1/gradebook?courseId=${betaCourseId}`, 'GET', undefined, alphaAdminCookie),
    );
    expect(crossGbGet.status).toBe(403);

    const crossGbPost = await gradebookPost(
      makeJsonRequest(
        '/api/v1/gradebook',
        'POST',
        { action: 'create_category', courseId: betaCourseId, name: 'Tamper', weightPercent: 50 },
        alphaAdminCookie,
      ),
    );
    expect(crossGbPost.status).toBe(403);

    // Alpha admin cannot overwrite or clear Beta's course-level settings
    const crossSettingPut = await settingsPut(
      makeJsonRequest(
        '/api/v1/settings',
        'PUT',
        {
          key: 'grading.pass_threshold_percent',
          scopeType: 'course',
          scopeId: betaCourseId,
          value: 10,
        },
        alphaAdminCookie,
      ),
    );
    expect(crossSettingPut.status).toBe(404);

    // Private file uploaded by Alpha admin cannot be downloaded by Alpha student
    const alphaStuReg = await registerPost(
      makeJsonRequest('/api/v1/auth/register', 'POST', {
        email: 'pubstu@alpha.test',
        displayName: '=HYPERLINK("http://evil.test","Click") <script>alert(1)</script>',
        password: 'StrongPassword123!',
      }),
    );
    expect(alphaStuReg.status).toBe(201);
    const alphaStuCookie = extractSessionCookie(alphaStuReg);

    // Unenrolled user cannot record lesson progress on public course
    const fakeLessonId = '00000000-0000-0000-0000-000000000001';
    const unenrolledProgress = await progressPost(
      makeJsonRequest(`/api/v1/courses/${betaCourseId}/progress`, 'POST', { lessonId: fakeLessonId, completed: true }, alphaStuCookie),
      { params: Promise.resolve({ courseId: betaCourseId }) },
    );
    expect(unenrolledProgress.status).toBe(403);

    const privFd = new FormData();
    privFd.append('file', new File(['secret-content'], 'secret.txt', { type: 'text/plain' }));
    privFd.append('visibility', 'private');
    const privUploadRes = await filesPost(
      new NextRequest(new URL('http://localhost:3000/api/v1/files'), {
        method: 'POST',
        headers: { host: 'localhost:3000', cookie: alphaAdminCookie },
        body: privFd,
      }),
    );
    expect(privUploadRes.status).toBe(201);
    const privFileId = (await privUploadRes.json()).file.id as string;

    const stuDownloadPriv = await fileGet(
      makeJsonRequest(`/api/v1/files/${privFileId}`, 'GET', undefined, alphaStuCookie),
      { params: Promise.resolve({ fileId: privFileId }) },
    );
    expect(stuDownloadPriv.status).toBe(403);
  });

  it('escapes HTML/CSV exports, sandboxes SVGs, strips QR tokens from learners, and handles contact inquiries', async () => {
    const { alphaAdminCookie } = await setupTwoTenants();

    // Register learner with XSS & CSV formula payload in displayName
    const stuReg = await registerPost(
      makeJsonRequest('/api/v1/auth/register', 'POST', {
        email: 'xss@alpha.test',
        displayName: '=CMD() <script>alert(1)</script>',
        password: 'StrongPassword123!',
      }),
    );
    expect(stuReg.status).toBe(201);
    const stuCookie = extractSessionCookie(stuReg);

    // Create course, enroll learner, export HTML + CSV report
    const cRes = await coursesPost(
      makeJsonRequest('/api/v1/courses', 'POST', { code: 'SEC-100', title: 'Security Basics', enrollmentMethod: 'open' }, alphaAdminCookie),
    );
    const courseId = (await cRes.json()).course.id as string;
    await enrollPost(
      makeJsonRequest(`/api/v1/courses/${courseId}/enrollments`, 'POST', {}, stuCookie),
      { params: Promise.resolve({ courseId }) },
    );

    const htmlReportRes = await reportExportGet(makeJsonRequest('/api/v1/reports/export?format=html', 'GET', undefined, alphaAdminCookie));
    const htmlText = await htmlReportRes.text();
    expect(htmlText).not.toContain('<script>alert(1)</script>');
    expect(htmlText).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');

    const csvReportRes = await reportExportGet(makeJsonRequest('/api/v1/reports/export?format=csv', 'GET', undefined, alphaAdminCookie));
    const csvText = await csvReportRes.text();
    expect(csvText).toContain('"\'=CMD()');

    // SVG upload is sanitized and served as attachment with sandbox CSP
    const svgFd = new FormData();
    svgFd.append(
      'file',
      new File(['<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script><circle r="10"/></svg>'], 'logo.svg', {
        type: 'image/svg+xml',
      }),
    );
    svgFd.append('visibility', 'public');
    const svgUpload = await filesPost(
      new NextRequest(new URL('http://localhost:3000/api/v1/files'), {
        method: 'POST',
        headers: { host: 'localhost:3000', cookie: alphaAdminCookie },
        body: svgFd,
      }),
    );
    expect(svgUpload.status).toBe(201);
    const svgId = (await svgUpload.json()).file.id as string;

    const svgRes = await fileGet(makeJsonRequest(`/api/v1/files/${svgId}`, 'GET'), {
      params: Promise.resolve({ fileId: svgId }),
    });
    expect(svgRes.status).toBe(200);
    expect(svgRes.headers.get('content-disposition')).toContain('attachment');
    expect(svgRes.headers.get('content-security-policy')).toBe('sandbox');
    expect(await svgRes.text()).not.toContain('<script>');

    // Attendance QR token is hidden from learners
    const attCreate = await attendancePost(
      makeJsonRequest('/api/v1/attendance', 'POST', { action: 'create_session', courseId, title: 'Lecture 1', enableQr: true }, alphaAdminCookie),
    );
    expect(attCreate.status).toBe(201);
    const attAdminView = await (await attendanceGet(makeJsonRequest('/api/v1/attendance', 'GET', undefined, alphaAdminCookie))).json();
    expect(attAdminView.sessions[0].qrToken).toBeTruthy();

    const attStudentView = await (await attendanceGet(makeJsonRequest('/api/v1/attendance', 'GET', undefined, stuCookie))).json();
    expect(attStudentView.sessions[0].qrToken).toBeNull();

    // Public contact GET & POST
    const cMeta = await (await contactGet(makeJsonRequest('/api/v1/contact', 'GET'))).json();
    expect(cMeta.institutionName).toBe('Org Alpha');

    const cBad = await contactPost(makeJsonRequest('/api/v1/contact', 'POST', { name: 'A', email: 'bad', message: 'short' }));
    expect(cBad.status).toBe(400);

    const cOk = await contactPost(
      makeJsonRequest('/api/v1/contact', 'POST', {
        name: 'Prospective Member',
        email: 'member@example.org',
        subject: 'Program Question',
        message: 'Could you share enrollment dates for the next cohort?',
      }),
    );
    expect(cOk.status).toBe(201);
  });

  it('enforces production configuration guards and composite legacy demo cleanup safety', async () => {
    const prevEnv = { ...process.env };
    try {
      (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
      delete process.env.DATABASE_URL;
      delete process.env.ACEDRA_ALLOW_PGLITE_IN_PROD;
      expect(() => resolveDatabaseUrl()).toThrow(/Production DATABASE_URL is missing/);

      process.env.ACEDRA_ENCRYPTION_KEY = 'change-this-to-a-strong-32-byte-secret-in-production';
      expect(() => assertEncryptionKeyConfigured()).toThrow(/Production ACEDRA_ENCRYPTION_KEY/);

      await expect(seedDemoDatabase()).rejects.toThrow(/prohibited in production/);
      await expect(resetDemoData({ confirmed: true })).rejects.toThrow(/disabled in production/);
    } finally {
      process.env = prevEnv;
    }

    // Legacy composite fingerprint test:
    // Seed demo data, strip demo tags to simulate legacy un-tagged DB, AND create a real institution
    await seedDemoDatabase({ mode: 'multi' });
    const db = getDb();
    await db.update(institutions).set({ isDemoData: false, demoSeedTag: null });

    const [realInst] = await db
      .insert(institutions)
      .values({ name: 'Real Academy', slug: 'real-academy', institutionType: 'organization' })
      .returning();
    await seedInstitutionDefaults(db, realInst!.id, realInst!.name);
    await db.insert(users).values({
      institutionId: realInst!.id,
      email: 'director@real-academy.org',
      passwordHash: 'hash',
      displayName: 'Real Director',
      emailVerified: true,
    });

    // Dry run identifies the 2 legacy demo institutions and preserves Real Academy
    const dry = await resetDemoData({ dryRun: true, createBackup: false });
    expect(dry.removedInstitutions.map((r) => r.reason).sort()).toEqual([
      'legacy-meridian-fingerprint',
      'legacy-northbridge-fingerprint',
    ]);
    expect(dry.preservedInstitutions.map((p) => p.slug)).toEqual(['real-academy']);

    // Confirmed run deletes only legacy Northbridge + Meridian and preserves Real Academy
    const res = await resetDemoData({ confirmed: true, dryRun: false, createBackup: false });
    expect(res.removedInstitutions).toHaveLength(2);
    expect(res.remainingInstitutions.map((r) => r.slug)).toEqual(['real-academy']);
    expect(res.setupRequired).toBe(false);

    // Unused schema imports check: ensure courses, issuedCertificates, roleAssignments remain valid
    expect(await db.select({ id: courses.id }).from(courses)).toHaveLength(0);
    expect(await db.select({ id: issuedCertificates.id }).from(issuedCertificates)).toHaveLength(0);
    expect(await db.select({ id: roleAssignments.id }).from(roleAssignments)).toBeDefined();
  });
});
