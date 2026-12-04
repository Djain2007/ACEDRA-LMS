import { beforeEach, describe, expect, it } from 'vitest';
import { initFreshTestDb, makeJsonRequest, extractSessionCookie } from './helpers';
import { POST as setupPost } from '@/app/api/v1/setup/route';
import { POST as usersPost } from '@/app/api/v1/users/route';
import { POST as loginPost } from '@/app/api/v1/auth/login/route';
import { POST as coursesPost } from '@/app/api/v1/courses/route';
import { POST as sectionPost } from '@/app/api/v1/courses/[courseId]/sections/route';
import { POST as lessonPost } from '@/app/api/v1/courses/[courseId]/lessons/route';
import { POST as enrollPost } from '@/app/api/v1/courses/[courseId]/enrollments/route';
import { POST as progressPost } from '@/app/api/v1/courses/[courseId]/progress/route';
import { GET as certsGet, POST as certsPost } from '@/app/api/v1/certificates/route';
import { GET as certPdfGet } from '@/app/api/v1/certificates/[certificateId]/pdf/route';
import { GET as verifyGet } from '@/app/api/v1/certificates/verify/[code]/route';

describe('Certificate Studio, Binary PDF Engine, Issuance Rules & Verification Logs', () => {
  let adminCookie = '';
  let student1Cookie = '';
  let student2Cookie = '';
  let student1Id = '';
  let courseId = '';
  let lessonId = '';

  beforeEach(async () => {
    await initFreshTestDb();

    const setupRes = await setupPost(
      makeJsonRequest('/api/v1/setup', 'POST', {
        deploymentMode: 'single',
        institutionName: 'Credential Academy',
        institutionSlug: 'cred-acad',
        adminDisplayName: 'Cred Admin',
        adminEmail: 'admin@cred.edu',
        adminPassword: 'StrongPassword123!',
      }),
    );
    adminCookie = extractSessionCookie(setupRes);

    const s1 = await (
      await usersPost(
        makeJsonRequest(
          '/api/v1/users',
          'POST',
          { displayName: 'Graduate Alice', email: 'alice@cred.edu', password: 'StrongPassword123!', roleKey: 'student' },
          adminCookie,
        ),
      )
    ).json();
    student1Id = s1.user.id;

    await usersPost(
      makeJsonRequest(
        '/api/v1/users',
        'POST',
        { displayName: 'Peer Bob', email: 'bob@cred.edu', password: 'StrongPassword123!', roleKey: 'student' },
        adminCookie,
      ),
    );

    student1Cookie = extractSessionCookie(
      await loginPost(
        makeJsonRequest('/api/v1/auth/login', 'POST', { email: 'alice@cred.edu', password: 'StrongPassword123!' }),
      ),
    );
    student2Cookie = extractSessionCookie(
      await loginPost(
        makeJsonRequest('/api/v1/auth/login', 'POST', { email: 'bob@cred.edu', password: 'StrongPassword123!' }),
      ),
    );

    const courseRes = await coursesPost(
      makeJsonRequest(
        '/api/v1/courses',
        'POST',
        {
          code: 'CERT-101',
          title: 'Systems Reliability Engineering',
          status: 'published',
          certificateEligible: true,
        },
        adminCookie,
      ),
    );
    courseId = (await courseRes.json()).course.id;

    const secRes = await sectionPost(
      makeJsonRequest(
        `/api/v1/courses/${courseId}/sections`,
        'POST',
        { title: 'Module 1', isPublished: true },
        adminCookie,
      ),
      { params: Promise.resolve({ courseId }) },
    );
    const sectionId = (await secRes.json()).section.id;

    const lesRes = await lessonPost(
      makeJsonRequest(
        `/api/v1/courses/${courseId}/lessons`,
        'POST',
        {
          sectionId,
          title: 'SLO Foundations',
          lessonType: 'rich_text',
          isPublished: true,
        },
        adminCookie,
      ),
      { params: Promise.resolve({ courseId }) },
    );
    lessonId = (await lesRes.json()).lesson.id;

    await enrollPost(
      makeJsonRequest(`/api/v1/courses/${courseId}/enrollments`, 'POST', { userId: student1Id }, adminCookie),
      { params: Promise.resolve({ courseId }) },
    );
  });

  it('auto-issues on completion per rules, generates valid %PDF-1.4 binary, enforces PDF authorization, reissues, revokes, and logs verification checks', async () => {
    // 1. Create custom template + issuance rule
    const tplRes = await certsPost(
      makeJsonRequest(
        '/api/v1/certificates',
        'POST',
        {
          action: 'create_template',
          name: 'Engineering Honors',
          titleText: 'Certificate of Mastery',
          subtitleText: 'Presented to',
          bodyTemplate: 'for mastering {{courseTitle}} on {{issuedDate}}.',
          signatoryName: 'Dr. Grace Lin',
          signatoryTitle: 'Dean of Engineering',
          pageSize: 'LETTER',
          orientation: 'landscape',
          sealText: 'CREDENTIAL VERIFIED',
        },
        adminCookie,
      ),
    );
    expect(tplRes.status).toBe(201);
    const tplId = (await tplRes.json()).template.id;

    const ruleRes = await certsPost(
      makeJsonRequest(
        '/api/v1/certificates',
        'POST',
        {
          action: 'upsert_rule',
          courseId,
          templateId: tplId,
          autoIssue: true,
          expiryDays: 365,
        },
        adminCookie,
      ),
    );
    expect(ruleRes.status).toBe(201);

    // 2. Complete the only lesson -> triggers automated issuance rule
    const progRes = await progressPost(
      makeJsonRequest(`/api/v1/courses/${courseId}/progress`, 'POST', { lessonId, completed: true }, student1Cookie),
      { params: Promise.resolve({ courseId }) },
    );
    expect(progRes.status).toBe(200);
    const progJson = await progRes.json();
    expect(progJson.progressPercent).toBe(100);
    expect(progJson.issuedCertificateCode).toMatch(/^ACD-[0-9A-F]{8}$/);

    // 3. Learner lists certificates & downloads official PDF
    const myCerts = await (await certsGet(makeJsonRequest('/api/v1/certificates', 'GET', undefined, student1Cookie))).json();
    expect(myCerts.issued).toHaveLength(1);
    const cert = myCerts.issued[0];
    expect(cert.certificateNumber).toContain('CERT10-');
    expect(cert.expiresAt).toBeTruthy();

    const pdfRes = await certPdfGet(
      makeJsonRequest(`/api/v1/certificates/${cert.id}/pdf`, 'GET', undefined, student1Cookie),
      { params: Promise.resolve({ certificateId: cert.id }) },
    );
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers.get('content-type')).toBe('application/pdf');
    const pdfBuf = Buffer.from(await pdfRes.arrayBuffer());
    const pdfStr = pdfBuf.toString('utf8');
    expect(pdfStr.startsWith('%PDF-1.4')).toBe(true);
    expect(pdfStr).toContain('Graduate Alice');
    expect(pdfStr).toContain(cert.verificationCode);

    // Another student cannot download Alice's PDF
    const forbiddenPdf = await certPdfGet(
      makeJsonRequest(`/api/v1/certificates/${cert.id}/pdf`, 'GET', undefined, student2Cookie),
      { params: Promise.resolve({ certificateId: cert.id }) },
    );
    expect(forbiddenPdf.status).toBe(403);

    // Admin sample template PDF preview works
    const previewPdf = await certPdfGet(
      makeJsonRequest(`/api/v1/certificates/preview/pdf?templateId=${tplId}`, 'GET', undefined, adminCookie),
      { params: Promise.resolve({ certificateId: 'preview' }) },
    );
    expect(previewPdf.status).toBe(200);
    expect(Buffer.from(await previewPdf.arrayBuffer()).toString('utf8').startsWith('%PDF-1.4')).toBe(true);

    // 4. Public verification records valid log entry
    const ver1 = await verifyGet(
      makeJsonRequest(`/api/v1/certificates/verify/${cert.verificationCode}`, 'GET'),
      { params: Promise.resolve({ code: cert.verificationCode }) },
    );
    expect(ver1.status).toBe(200);
    const ver1Json = await ver1.json();
    expect(ver1Json.valid).toBe(true);
    expect(ver1Json.status).toBe('valid');

    // 5. Reissue produces new verification code, and revoke marks it revoked
    const reissueRes = await certsPost(
      makeJsonRequest('/api/v1/certificates', 'POST', { action: 'reissue', certificateId: cert.id }, adminCookie),
    );
    expect(reissueRes.status).toBe(201);
    const newCode = (await reissueRes.json()).certificate.verificationCode;
    expect(newCode).not.toBe(cert.verificationCode);

    const revRes = await certsPost(
      makeJsonRequest(
        '/api/v1/certificates',
        'POST',
        { action: 'revoke', certificateId: cert.id, reason: 'Superseded by audit' },
        adminCookie,
      ),
    );
    expect(revRes.status).toBe(200);

    const ver2 = await verifyGet(
      makeJsonRequest(`/api/v1/certificates/verify/${newCode}`, 'GET'),
      { params: Promise.resolve({ code: newCode }) },
    );
    expect(ver2.status).toBe(200);
    const ver2Json = await ver2.json();
    expect(ver2Json.valid).toBe(false);
    expect(ver2Json.status).toBe('revoked');

    const adminOverview = await (await certsGet(makeJsonRequest('/api/v1/certificates', 'GET', undefined, adminCookie))).json();
    expect(adminOverview.verificationLogs.length).toBeGreaterThanOrEqual(2);
    expect(adminOverview.summary.revokedCount).toBe(1);
  });
});
