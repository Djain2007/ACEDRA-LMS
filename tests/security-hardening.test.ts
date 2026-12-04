import { beforeEach, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { initFreshTestDb, makeJsonRequest, extractSessionCookie } from './helpers';
import { middleware } from '@/middleware';
import { sanitizeHtml, sanitizeSvg, validateSafeExternalUrl } from '@/server/security/sanitize';
import { POST as setupPost } from '@/app/api/v1/setup/route';
import { POST as registerPost } from '@/app/api/v1/auth/register/route';
import { POST as loginPost } from '@/app/api/v1/auth/login/route';
import { POST as usersPost, GET as usersGet } from '@/app/api/v1/users/route';
import { POST as coursesPost } from '@/app/api/v1/courses/route';
import { POST as assignPost, GET as assignGet } from '@/app/api/v1/assignments/route';
import { POST as bankPost } from '@/app/api/v1/question-banks/route';
import { POST as quizPost } from '@/app/api/v1/quizzes/route';
import { POST as attemptPost, PATCH as attemptPatch } from '@/app/api/v1/quizzes/[quizId]/attempt/route';
import { POST as enrollPost } from '@/app/api/v1/courses/[courseId]/enrollments/route';
import { POST as integrationsPost } from '@/app/api/v1/integrations/route';
import { POST as standardsPost } from '@/app/api/v1/standards/route';
import { GET as securityAssessGet } from '@/app/api/v1/security/assessment/route';
import { GET as adminExportGet } from '@/app/api/v1/admin/export/route';

describe('Security Hardening, Essay Grading, Open Standards Import & Audited Export', () => {
  let adminCookie = '';
  let studentCookie = '';
  let studentId = '';

  beforeEach(async () => {
    await initFreshTestDb();

    const setupRes = await setupPost(
      makeJsonRequest('/api/v1/setup', 'POST', {
        deploymentMode: 'single',
        institutionName: 'Security Test Academy',
        institutionSlug: 'sec-acad',
        adminDisplayName: 'Sec Owner',
        adminEmail: 'owner@sec.edu',
        adminPassword: 'StrongPassword123!',
      }),
    );
    adminCookie = extractSessionCookie(setupRes);

    const stu = await (
      await usersPost(
        makeJsonRequest(
          '/api/v1/users',
          'POST',
          { displayName: 'Student Sec', email: 'student@sec.edu', password: 'StrongPassword123!', roleKey: 'student' },
          adminCookie,
        ),
      )
    ).json();
    studentId = stu.user.id;

    studentCookie = extractSessionCookie(
      await loginPost(
        makeJsonRequest('/api/v1/auth/login', 'POST', { email: 'student@sec.edu', password: 'StrongPassword123!' }),
      ),
    );
  });

  it('sets security headers in middleware and blocks XSS/SVG payloads and SSRF private IPs', async () => {
    const res = middleware(new NextRequest(new URL('http://localhost:3000/login')));
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(res.headers.get('X-Frame-Options')).toBe('SAMEORIGIN');
    expect(res.headers.get('Content-Security-Policy')).toContain("default-src 'self'");

    const cleanHtml = sanitizeHtml('<p onclick="alert(1)">Hello</p><script>evil()</script><a href="javascript:alert(1)">bad</a>');
    expect(cleanHtml).not.toContain('<script');
    expect(cleanHtml).not.toContain('onclick');
    expect(cleanHtml).not.toContain('javascript:');

    const cleanSvg = sanitizeSvg('<svg><foreignObject><body onload="alert(1)"/></foreignObject><circle/></svg>');
    expect(cleanSvg).not.toContain('foreignObject');

    expect(validateSafeExternalUrl('http://127.0.0.1:8080/admin').valid).toBe(false);
    expect(validateSafeExternalUrl('http://169.254.169.254/latest/meta-data').valid).toBe(false);
    expect(validateSafeExternalUrl('http://10.0.0.5/hook').valid).toBe(false);
    expect(validateSafeExternalUrl('https://hooks.example.org/events').valid).toBe(true);

    // SSRF webhook creation rejected server-side
    const hookRes = await integrationsPost(
      makeJsonRequest(
        '/api/v1/integrations',
        'POST',
        {
          kind: 'webhook',
          name: 'Metadata Leak',
          targetUrl: 'http://169.254.169.254/latest/meta-data/',
          events: ['course.published'],
        },
        adminCookie,
      ),
    );
    expect(hookRes.status).toBe(400);
  });

  it('enforces strong password rules on self-registration and filters portal=learn assignments by enrollment', async () => {
    const weakReg = await registerPost(
      makeJsonRequest('/api/v1/auth/register', 'POST', {
        displayName: 'Weak User',
        email: 'weak@sec.edu',
        password: 'weakpassword',
      }),
    );
    expect(weakReg.status).toBe(400);

    // Create two courses; enroll student ONLY in course A
    const cA = (
      await (
        await coursesPost(
          makeJsonRequest('/api/v1/courses', 'POST', { code: 'SEC-1', title: 'Course A', status: 'published' }, adminCookie),
        )
      ).json()
    ).course.id;
    const cB = (
      await (
        await coursesPost(
          makeJsonRequest('/api/v1/courses', 'POST', { code: 'SEC-2', title: 'Course B', status: 'published' }, adminCookie),
        )
      ).json()
    ).course.id;

    await enrollPost(
      makeJsonRequest(`/api/v1/courses/${cA}/enrollments`, 'POST', { userId: studentId }, adminCookie),
      { params: Promise.resolve({ courseId: cA }) },
    );

    await assignPost(
      makeJsonRequest('/api/v1/assignments', 'POST', { courseId: cA, title: 'Enrolled Assign', maxMarks: 50 }, adminCookie),
    );
    await assignPost(
      makeJsonRequest('/api/v1/assignments', 'POST', { courseId: cB, title: 'Unenrolled Assign', maxMarks: 50 }, adminCookie),
    );

    // Admin viewing student portal=learn does not see unenrolled assignments
    const adminLearnView = await (
      await assignGet(makeJsonRequest('/api/v1/assignments?portal=learn', 'GET', undefined, adminCookie))
    ).json();
    expect(adminLearnView.assignments).toHaveLength(0);

    const stuView = await (
      await assignGet(makeJsonRequest('/api/v1/assignments?portal=learn', 'GET', undefined, studentCookie))
    ).json();
    expect(stuView.assignments.map((a: { title: string }) => a.title)).toEqual(['Enrolled Assign']);
  });

  it('supports manual essay quiz grading, Common Cartridge/OneRoster imports, security assessment & sanitized institution export', async () => {
    const cId = (
      await (
        await coursesPost(
          makeJsonRequest('/api/v1/courses', 'POST', { code: 'ESSAY-1', title: 'Essay Course', status: 'published' }, adminCookie),
        )
      ).json()
    ).course.id;

    await enrollPost(
      makeJsonRequest(`/api/v1/courses/${cId}/enrollments`, 'POST', { userId: studentId }, adminCookie),
      { params: Promise.resolve({ courseId: cId }) },
    );

    const bankId = (
      await (
        await bankPost(makeJsonRequest('/api/v1/question-banks', 'POST', { kind: 'bank', title: 'Essay Bank' }, adminCookie))
      ).json()
    ).bank.id;

    const essayQId = (
      await (
        await bankPost(
          makeJsonRequest(
            '/api/v1/question-banks',
            'POST',
            {
              kind: 'question',
              bankId,
              questionType: 'essay',
              prompt: 'Explain zero-trust architecture.',
              marks: 20,
            },
            adminCookie,
          ),
        )
      ).json()
    ).question.id;

    const quizId = (
      await (
        await quizPost(
          makeJsonRequest(
            '/api/v1/quizzes',
            'POST',
            { courseId: cId, title: 'Essay Midterm', questionIds: [essayQId] },
            adminCookie,
          ),
        )
      ).json()
    ).quiz.id;

    // Student submits essay attempt -> status 'submitted' awaiting manual grade
    const attRes = await attemptPost(
      makeJsonRequest(
        `/api/v1/quizzes/${quizId}/attempt`,
        'POST',
        { answers: { [essayQId]: 'Never trust, always verify every request.' } },
        studentCookie,
      ),
      { params: Promise.resolve({ quizId }) },
    );
    expect(attRes.status).toBe(201);
    const attBody = await attRes.json();
    expect(attBody.attempt.status).toBe('submitted');

    // Instructor grades essay manually -> status 'graded' & score=18
    const gradeRes = await attemptPatch(
      makeJsonRequest(
        `/api/v1/quizzes/${quizId}/attempt`,
        'PATCH',
        { attemptId: attBody.attempt.id, scores: [{ questionId: essayQId, marksAwarded: 18, feedback: 'Well argued.' }] },
        adminCookie,
      ),
      { params: Promise.resolve({ quizId }) },
    );
    expect(gradeRes.status).toBe(200);
    const graded = await gradeRes.json();
    expect(graded.attempt.status).toBe('graded');
    expect(Number(graded.attempt.score)).toBe(18);
    expect(graded.attempt.passed).toBe(true);

    // OneRoster CSV import + Common Cartridge XML import
    const orImport = await standardsPost(
      makeJsonRequest(
        '/api/v1/standards',
        'POST',
        {
          kind: 'oneroster_users',
          csvText: 'sourcedId,status,enabledUser,email,username,givenName,familyName,role\n1,active,true,rostered@sec.edu,rostered@sec.edu,Rostered,Learner,student',
        },
        adminCookie,
      ),
    );
    expect(orImport.status).toBe(201);
    expect((await orImport.json()).importedCount).toBe(1);

    const ccImport = await standardsPost(
      makeJsonRequest(
        '/api/v1/standards',
        'POST',
        {
          kind: 'common_cartridge',
          xmlText: '<manifest><metadata><lom><general><identifier><entry>CC101</entry></identifier><title><string>Cartridge Course</string></title></general></lom></metadata><organizations><organization><item identifier="ROOT"><item identifier="SEC_1"><title>Week 1</title><item identifier="ITEM_1"><title>Intro Reading</title></item></item></item></organization></organizations></manifest>',
        },
        adminCookie,
      ),
    );
    expect(ccImport.status).toBe(201);
    expect((await ccImport.json()).lessonsCount).toBe(1);

    // Pagination on /api/v1/users
    const pagedUsers = await (
      await usersGet(makeJsonRequest('/api/v1/users?limit=2&offset=0', 'GET', undefined, adminCookie))
    ).json();
    expect(pagedUsers.users).toHaveLength(2);
    expect(pagedUsers.pagination.hasMore).toBe(true);

    // Live security assessment
    const assessRes = await securityAssessGet(makeJsonRequest('/api/v1/security/assessment', 'GET', undefined, adminCookie));
    expect(assessRes.status).toBe(200);
    expect((await assessRes.json()).checks.length).toBeGreaterThanOrEqual(6);

    // Auditable export omits all password hashes & secrets
    const exportRes = await adminExportGet(makeJsonRequest('/api/v1/admin/export', 'GET', undefined, adminCookie));
    expect(exportRes.status).toBe(200);
    const rawExport = await exportRes.text();
    expect(rawExport).not.toContain('passwordHash');
    expect(rawExport).not.toContain('scrypt$');
  });
});
