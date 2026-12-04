import { beforeEach, describe, expect, it } from 'vitest';
import { initFreshTestDb, makeJsonRequest, extractSessionCookie } from './helpers';
import { POST as setupPost } from '@/app/api/v1/setup/route';
import { POST as instPost } from '@/app/api/v1/institutions/route';
import { POST as loginPost } from '@/app/api/v1/auth/login/route';
import { POST as usersPost } from '@/app/api/v1/users/route';
import { POST as coursesPost } from '@/app/api/v1/courses/route';
import { POST as sectionPost } from '@/app/api/v1/courses/[courseId]/sections/route';
import { POST as lessonPost } from '@/app/api/v1/courses/[courseId]/lessons/route';
import { POST as enrollPost } from '@/app/api/v1/courses/[courseId]/enrollments/route';
import { POST as certPost } from '@/app/api/v1/certificates/route';
import { GET as verifyCertGet } from '@/app/api/v1/certificates/verify/[code]/route';
import { PATCH as pluginPatch } from '@/app/api/v1/plugins/route';
import { POST as attendancePost } from '@/app/api/v1/attendance/route';
import { GET as brandingGet, PUT as brandingPut } from '@/app/api/v1/branding/route';
import { GET as standardsGet, POST as standardsPost } from '@/app/api/v1/standards/route';
import { GET as analyticsGet } from '@/app/api/v1/analytics/route';

describe('Institutional Features, Plugins, Branding Isolation & Open Standards', () => {
  let instACookie = '';
  let instBCookie = '';
  let instAId = '';
  let instBId = '';
  let stuAId = '';
  let stuACookie = '';
  let courseId = '';

  beforeEach(async () => {
    await initFreshTestDb();
    const setupRes = await setupPost(
      makeJsonRequest('/api/v1/setup', 'POST', {
        institutionName: 'Institution Alpha',
        institutionSlug: 'alpha',
        institutionType: 'university',
        adminDisplayName: 'Admin A',
        adminEmail: 'admin@alpha.edu',
        adminPassword: 'Password123!',
      }),
    );
    instAId = (await setupRes.json()).institution.id;
    instACookie = extractSessionCookie(setupRes);

    const instBRes = await instPost(
      makeJsonRequest(
        '/api/v1/institutions',
        'POST',
        {
          name: 'Institution Beta',
          slug: 'beta',
          institutionType: 'company',
          ownerEmail: 'admin@beta.com',
          ownerDisplayName: 'Admin B',
          ownerPassword: 'Password123!',
        },
        instACookie,
      ),
    );
    instBId = (await instBRes.json()).institution.id;
    instBCookie = extractSessionCookie(
      await loginPost(makeJsonRequest('/api/v1/auth/login', 'POST', { email: 'admin@beta.com', password: 'Password123!' })),
    );

    const stuRes = await usersPost(
      makeJsonRequest(
        '/api/v1/users',
        'POST',
        { displayName: 'Learner A', email: 'learner@alpha.edu', password: 'Password123!', roleKey: 'student' },
        instACookie,
      ),
    );
    stuAId = (await stuRes.json()).user.id;
    stuACookie = extractSessionCookie(
      await loginPost(makeJsonRequest('/api/v1/auth/login', 'POST', { email: 'learner@alpha.edu', password: 'Password123!' })),
    );

    const cRes = await coursesPost(
      makeJsonRequest('/api/v1/courses', 'POST', { code: 'STD-101', title: 'Standards Course', enrollmentMethod: 'open' }, instACookie),
    );
    courseId = (await cRes.json()).course.id;
    const secRes = await sectionPost(
      makeJsonRequest(`/api/v1/courses/${courseId}/sections`, 'POST', { title: 'Unit 1', isPublished: true }, instACookie),
      { params: Promise.resolve({ courseId }) },
    );
    const secId = (await secRes.json()).section.id;
    await lessonPost(
      makeJsonRequest(`/api/v1/courses/${courseId}/lessons`, 'POST', { sectionId: secId, title: 'Intro', isPublished: true }, instACookie),
      { params: Promise.resolve({ courseId }) },
    );
    await enrollPost(
      makeJsonRequest(`/api/v1/courses/${courseId}/enrollments`, 'POST', { userId: stuAId }, instACookie),
      { params: Promise.resolve({ courseId }) },
    );
  });

  it('issues, publicly verifies, and revokes certificates', async () => {
    const issueRes = await certPost(
      makeJsonRequest('/api/v1/certificates', 'POST', { action: 'issue', courseId, userId: stuAId }, instACookie),
    );
    expect(issueRes.status).toBe(201);
    const { certificate } = await issueRes.json();

    const verifyValid = await verifyCertGet(
      makeJsonRequest(`/api/v1/certificates/verify/${certificate.verificationCode}`, 'GET'),
      { params: Promise.resolve({ code: certificate.verificationCode }) },
    );
    expect(verifyValid.status).toBe(200);
    expect((await verifyValid.json()).valid).toBe(true);

    // Revoke certificate
    await certPost(
      makeJsonRequest('/api/v1/certificates', 'POST', { action: 'revoke', certificateId: certificate.id, reason: 'Audit correction' }, instACookie),
    );
    const verifyRevoked = await verifyCertGet(
      makeJsonRequest(`/api/v1/certificates/verify/${certificate.verificationCode}`, 'GET'),
      { params: Promise.resolve({ code: certificate.verificationCode }) },
    );
    const revokedJson = await verifyRevoked.json();
    expect(revokedJson.valid).toBe(false);
    expect(revokedJson.status).toBe('revoked');
  });

  it('isolates branding across tenants', async () => {
    await brandingPut(
      makeJsonRequest('/api/v1/branding', 'PUT', { institutionId: instAId, primaryColor: '#112233' }, instACookie),
    );
    await brandingPut(
      makeJsonRequest('/api/v1/branding', 'PUT', { institutionId: instBId, primaryColor: '#445566' }, instBCookie),
    );

    const bA = await (await brandingGet(makeJsonRequest('/api/v1/branding', 'GET', undefined, instACookie))).json();
    const bB = await (await brandingGet(makeJsonRequest('/api/v1/branding', 'GET', undefined, instBCookie))).json();

    expect(bA.branding.primaryColor).toBe('#112233');
    expect(bB.branding.primaryColor).toBe('#445566');
  });

  it('disabling optional QR attendance plugin blocks QR check-in without breaking manual attendance or core LMS', async () => {
    const sessRes = await attendancePost(
      makeJsonRequest('/api/v1/attendance', 'POST', { action: 'create_session', courseId, title: 'Lecture 1', enableQr: true }, instACookie),
    );
    const qrToken = (await sessRes.json()).session.qrToken;
    expect(qrToken).toBeTruthy();

    // Disable qr-attendance plugin
    const disRes = await pluginPatch(
      makeJsonRequest('/api/v1/plugins', 'PATCH', { pluginId: 'qr-attendance', enabled: false }, instACookie),
    );
    expect(disRes.status).toBe(200);

    // QR check-in is gracefully rejected
    const qrFail = await attendancePost(
      makeJsonRequest('/api/v1/attendance', 'POST', { action: 'qr_checkin', qrToken }, stuACookie),
    );
    expect(qrFail.status).toBe(400);

    // Manual attendance still works cleanly
    const sessId = (await (await attendancePost(
      makeJsonRequest('/api/v1/attendance', 'POST', { action: 'create_session', courseId, title: 'Lecture 2', enableQr: false }, instACookie),
    )).json()).session.id;
    const manualOk = await attendancePost(
      makeJsonRequest('/api/v1/attendance', 'POST', { action: 'mark', sessionId: sessId, userId: stuAId, status: 'present' }, instACookie),
    );
    expect(manualOk.status).toBe(200);
  });

  it('exports OneRoster CSV, Common Cartridge XML, QTI 3.0 XML round-trip, and computes real analytics', async () => {
    const oneRosterRes = await standardsGet(makeJsonRequest('/api/v1/standards?format=oneroster_users', 'GET', undefined, instACookie));
    expect(oneRosterRes.status).toBe(200);
    expect(await oneRosterRes.text()).toContain('sourcedId,status,enabledUser,email');

    const ccRes = await standardsGet(makeJsonRequest(`/api/v1/standards?format=common_cartridge&courseId=${courseId}`, 'GET', undefined, instACookie));
    expect(ccRes.status).toBe(200);
    expect(await ccRes.text()).toContain('<schema>IMS Common Cartridge</schema>');

    const sampleQti = `<?xml version="1.0" encoding="UTF-8"?>
<qti-assessment-test identifier="T1" title="Sample">
  <qti-assessment-item identifier="Q1" title="Sample" data-marks="3">
    <qti-response-declaration identifier="RESPONSE"><qti-correct-response><qti-value>CHOICE_1</qti-value></qti-correct-response></qti-response-declaration>
    <qti-item-body><p>Capital of France?</p><qti-choice-interaction><qti-simple-choice identifier="CHOICE_0">Rome</qti-simple-choice><qti-simple-choice identifier="CHOICE_1">Paris</qti-simple-choice></qti-choice-interaction></qti-item-body>
  </qti-assessment-item>
</qti-assessment-test>`;

    const importRes = await standardsPost(
      makeJsonRequest('/api/v1/standards', 'POST', { kind: 'qti_xml', bankTitle: 'Geography QTI', xmlText: sampleQti }, instACookie),
    );
    expect(importRes.status).toBe(201);
    const { bankId, importedCount } = await importRes.json();
    expect(importedCount).toBe(1);

    const exportQtiRes = await standardsGet(makeJsonRequest(`/api/v1/standards?format=qti_xml&bankId=${bankId}`, 'GET', undefined, instACookie));
    expect(exportQtiRes.status).toBe(200);
    expect(await exportQtiRes.text()).toContain('Capital of France?');

    const analyticsRes = await analyticsGet(makeJsonRequest('/api/v1/analytics', 'GET', undefined, instACookie));
    expect(analyticsRes.status).toBe(200);
    const analyticsJson = await analyticsRes.json();
    expect(analyticsJson.summary.totalCourses).toBe(1);
    expect(analyticsJson.summary.totalEnrollments).toBe(1);
  });
});
