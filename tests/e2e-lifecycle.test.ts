import { beforeEach, describe, expect, it } from 'vitest';
import { initFreshTestDb, makeJsonRequest, extractSessionCookie } from './helpers';
import { POST as setupPost } from '@/app/api/v1/setup/route';
import { GET as healthGet } from '@/app/api/v1/health/route';
import { PUT as emailConfigPut, GET as emailConfigGet } from '@/app/api/v1/email/config/route';
import { POST as usersPost } from '@/app/api/v1/users/route';
import { POST as loginPost } from '@/app/api/v1/auth/login/route';
import { POST as coursesPost } from '@/app/api/v1/courses/route';
import { POST as sectionPost } from '@/app/api/v1/courses/[courseId]/sections/route';
import { POST as lessonPost } from '@/app/api/v1/courses/[courseId]/lessons/route';
import { POST as enrollPost } from '@/app/api/v1/courses/[courseId]/enrollments/route';
import { POST as assignPost } from '@/app/api/v1/assignments/route';
import { POST as subPost, PATCH as subPatch } from '@/app/api/v1/submissions/route';
import { POST as bankPost } from '@/app/api/v1/question-banks/route';
import { POST as quizPost } from '@/app/api/v1/quizzes/route';
import { POST as attemptPost, PATCH as attemptPatch } from '@/app/api/v1/quizzes/[quizId]/attempt/route';
import { POST as progressPost } from '@/app/api/v1/courses/[courseId]/progress/route';
import { POST as certsPost, GET as certsGet } from '@/app/api/v1/certificates/route';
import { GET as certPdfGet } from '@/app/api/v1/certificates/[certificateId]/pdf/route';
import { GET as verifyGet } from '@/app/api/v1/certificates/verify/[code]/route';
import { GET as gradebookGet } from '@/app/api/v1/gradebook/route';
import { GET as auditGet } from '@/app/api/v1/audit-logs/route';

describe('End-to-End LMS Lifecycle: Clean Setup -> Course -> Assessments -> Gradebook -> Verified PDF Certificate', () => {
  beforeEach(async () => {
    await initFreshTestDb();
  });

  it('executes complete real institutional teaching and credentialing lifecycle without demo fixtures', async () => {
    // 1. Clean 8-step installation
    const setupRes = await setupPost(
      makeJsonRequest('/api/v1/setup', 'POST', {
        deploymentMode: 'single',
        institutionName: 'Open Science Institute',
        shortName: 'OSI',
        institutionSlug: 'osi-lms',
        institutionType: 'university',
        hierarchyPreset: 'university',
        timezone: 'UTC',
        locale: 'en-US',
        currency: 'USD',
        adminDisplayName: 'OSI Provost',
        adminEmail: 'provost@osi.edu',
        adminPassword: 'StrongPassword123!',
        branding: { primaryColor: '#1E293B', accentColor: '#2563EB' },
        installationChoice: 'clean',
      }),
    );
    expect(setupRes.status).toBe(201);
    const adminCookie = extractSessionCookie(setupRes);

    const health = await (await healthGet()).json();
    expect(health.initialized).toBe(true);
    expect(health.mode).toBe('single');
    expect(health.isDemoSeeded).toBe(false);

    // 2. Configure institutional SMTP settings securely
    const smtpSave = await emailConfigPut(
      makeJsonRequest(
        '/api/v1/email/config',
        'PUT',
        {
          providerType: 'console',
          senderEmail: 'registrar@osi.edu',
          senderName: 'OSI Registrar',
          enabled: false,
        },
        adminCookie,
      ),
    );
    expect(smtpSave.status).toBe(200);
    const cfgView = await (await emailConfigGet(makeJsonRequest('/api/v1/email/config', 'GET', undefined, adminCookie))).json();
    expect(cfgView.config.senderEmail).toBe('registrar@osi.edu');

    // 3. Provision Instructor + Student accounts
    const instCreate = await (
      await usersPost(
        makeJsonRequest(
          '/api/v1/users',
          'POST',
          { displayName: 'Prof. Rivera', email: 'rivera@osi.edu', password: 'StrongPassword123!', roleKey: 'instructor' },
          adminCookie,
        ),
      )
    ).json();
    const stuCreate = await (
      await usersPost(
        makeJsonRequest(
          '/api/v1/users',
          'POST',
          { displayName: 'Learner Lin', email: 'lin@osi.edu', password: 'StrongPassword123!', roleKey: 'student' },
          adminCookie,
        ),
      )
    ).json();

    const instructorCookie = extractSessionCookie(
      await loginPost(
        makeJsonRequest('/api/v1/auth/login', 'POST', { email: 'rivera@osi.edu', password: 'StrongPassword123!' }),
      ),
    );
    const studentCookie = extractSessionCookie(
      await loginPost(
        makeJsonRequest('/api/v1/auth/login', 'POST', { email: 'lin@osi.edu', password: 'StrongPassword123!' }),
      ),
    );
    const studentId = stuCreate.user.id;
    expect(instCreate.user.id).toBeTruthy();

    // 4. Instructor creates published course, section, lesson, assignment, essay quiz, and admin attaches cert rule
    const courseRes = await coursesPost(
      makeJsonRequest(
        '/api/v1/courses',
        'POST',
        {
          code: 'OSI-401',
          title: 'Applied Cryptography',
          status: 'published',
          certificateEligible: true,
        },
        instructorCookie,
      ),
    );
    expect(courseRes.status).toBe(201);
    const courseId = (await courseRes.json()).course.id;

    const sectionId = (
      await (
        await sectionPost(
          makeJsonRequest(`/api/v1/courses/${courseId}/sections`, 'POST', { title: 'Unit 1', isPublished: true }, instructorCookie),
          { params: Promise.resolve({ courseId }) },
        )
      ).json()
    ).section.id;

    const lessonId = (
      await (
        await lessonPost(
          makeJsonRequest(
            `/api/v1/courses/${courseId}/lessons`,
            'POST',
            { sectionId, title: 'AEAD Ciphers', lessonType: 'rich_text', isPublished: true },
            instructorCookie,
          ),
          { params: Promise.resolve({ courseId }) },
        )
      ).json()
    ).lesson.id;

    const assignmentId = (
      await (
        await assignPost(
          makeJsonRequest(
            '/api/v1/assignments',
            'POST',
            { courseId, title: 'AES-GCM Implementation Review', maxMarks: 100 },
            instructorCookie,
          ),
        )
      ).json()
    ).assignment.id;

    const bankId = (
      await (
        await bankPost(makeJsonRequest('/api/v1/question-banks', 'POST', { kind: 'bank', title: 'Crypto Bank' }, instructorCookie))
      ).json()
    ).bank.id;

    const essayQId = (
      await (
        await bankPost(
          makeJsonRequest(
            '/api/v1/question-banks',
            'POST',
            { kind: 'question', bankId, questionType: 'essay', prompt: 'Compare CTR and GCM modes.', marks: 50 },
            instructorCookie,
          ),
        )
      ).json()
    ).question.id;

    const quizId = (
      await (
        await quizPost(
          makeJsonRequest('/api/v1/quizzes', 'POST', { courseId, title: 'Module Check', questionIds: [essayQId] }, instructorCookie),
        )
      ).json()
    ).quiz.id;

    await certsPost(
      makeJsonRequest('/api/v1/certificates', 'POST', { action: 'upsert_rule', courseId, autoIssue: true }, adminCookie),
    );

    // 5. Enroll student, complete assignment, quiz, and lesson -> 100% progress & auto-certificate
    await enrollPost(
      makeJsonRequest(`/api/v1/courses/${courseId}/enrollments`, 'POST', { userId: studentId }, adminCookie),
      { params: Promise.resolve({ courseId }) },
    );

    const subRes = await subPost(
      makeJsonRequest(
        '/api/v1/submissions',
        'POST',
        { assignmentId, submissionType: 'text', textContent: 'Nonce uniqueness guarantees confidentiality and tag integrity.' },
        studentCookie,
      ),
    );
    expect(subRes.status).toBe(201);
    const subId = (await subRes.json()).submission.id;

    const gradeSubRes = await subPatch(
      makeJsonRequest('/api/v1/submissions', 'PATCH', { submissionId: subId, score: 96, feedback: 'Excellent' }, instructorCookie),
    );
    expect(gradeSubRes.status).toBe(200);

    const quizAttRes = await attemptPost(
      makeJsonRequest(`/api/v1/quizzes/${quizId}/attempt`, 'POST', { answers: { [essayQId]: 'GCM adds GHASH authentication.' } }, studentCookie),
      { params: Promise.resolve({ quizId }) },
    );
    const attemptId = (await quizAttRes.json()).attempt.id;

    await attemptPatch(
      makeJsonRequest(
        `/api/v1/quizzes/${quizId}/attempt`,
        'PATCH',
        { attemptId, scores: [{ questionId: essayQId, marksAwarded: 48 }] },
        instructorCookie,
      ),
      { params: Promise.resolve({ quizId }) },
    );

    const progRes = await progressPost(
      makeJsonRequest(`/api/v1/courses/${courseId}/progress`, 'POST', { lessonId, completed: true }, studentCookie),
      { params: Promise.resolve({ courseId }) },
    );
    const progJson = await progRes.json();
    expect(progJson.progressPercent).toBe(100);
    expect(progJson.issuedCertificateCode).toMatch(/^ACD-/);

    // Verify gradebook shows graded scores
    const gbJson = await (
      await gradebookGet(makeJsonRequest(`/api/v1/gradebook?courseId=${courseId}`, 'GET', undefined, instructorCookie))
    ).json();
    expect(gbJson.rows[0].percentage).toBeGreaterThan(90);

    // 6. Download PDF, publicly verify active, then revoke & verify revoked
    const myCerts = await (await certsGet(makeJsonRequest('/api/v1/certificates', 'GET', undefined, studentCookie))).json();
    const cert = myCerts.issued[0];
    const pdfRes = await certPdfGet(
      makeJsonRequest(`/api/v1/certificates/${cert.id}/pdf`, 'GET', undefined, studentCookie),
      { params: Promise.resolve({ certificateId: cert.id }) },
    );
    expect(pdfRes.status).toBe(200);
    expect(Buffer.from(await pdfRes.arrayBuffer()).toString('utf8').startsWith('%PDF-1.4')).toBe(true);

    const pubValid = await (
      await verifyGet(
        makeJsonRequest(`/api/v1/certificates/verify/${cert.verificationCode}`, 'GET'),
        { params: Promise.resolve({ code: cert.verificationCode }) },
      )
    ).json();
    expect(pubValid.valid).toBe(true);

    await certsPost(
      makeJsonRequest(
        '/api/v1/certificates',
        'POST',
        { action: 'revoke', certificateId: cert.id, reason: 'End-of-cycle verification' },
        adminCookie,
      ),
    );
    const pubRevoked = await (
      await verifyGet(
        makeJsonRequest(`/api/v1/certificates/verify/${cert.verificationCode}`, 'GET'),
        { params: Promise.resolve({ code: cert.verificationCode }) },
      )
    ).json();
    expect(pubRevoked.valid).toBe(false);
    expect(pubRevoked.status).toBe('revoked');

    const auditJson = await (await auditGet(makeJsonRequest('/api/v1/audit-logs', 'GET', undefined, adminCookie))).json();
    expect(auditJson.logs.some((l: { action: string }) => l.action === 'installation.initialized')).toBe(true);
    expect(auditJson.logs.some((l: { action: string }) => l.action === 'certificate.revoked')).toBe(true);
  });
});
