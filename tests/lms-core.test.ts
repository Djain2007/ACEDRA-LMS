import { beforeEach, describe, expect, it } from 'vitest';
import { initFreshTestDb, makeJsonRequest, extractSessionCookie } from './helpers';
import { POST as setupPost } from '@/app/api/v1/setup/route';
import { POST as usersPost } from '@/app/api/v1/users/route';
import { POST as loginPost } from '@/app/api/v1/auth/login/route';
import { POST as coursesPost } from '@/app/api/v1/courses/route';
import { PATCH as coursePatch } from '@/app/api/v1/courses/[courseId]/route';
import { POST as sectionPost } from '@/app/api/v1/courses/[courseId]/sections/route';
import { POST as lessonPost } from '@/app/api/v1/courses/[courseId]/lessons/route';
import { POST as enrollPost } from '@/app/api/v1/courses/[courseId]/enrollments/route';
import { POST as progressPost } from '@/app/api/v1/courses/[courseId]/progress/route';
import { POST as assignPost } from '@/app/api/v1/assignments/route';
import { GET as subGet, POST as subPost, PATCH as subPatch } from '@/app/api/v1/submissions/route';
import { POST as bankPost } from '@/app/api/v1/question-banks/route';
import { POST as quizPost } from '@/app/api/v1/quizzes/route';
import { POST as attemptPost } from '@/app/api/v1/quizzes/[quizId]/attempt/route';
import { GET as gradebookGet } from '@/app/api/v1/gradebook/route';

describe('Core LMS: Courses, Progress, Assignments, Quizzes, Gradebook & Authorization', () => {
  let adminCookie = '';
  let instCookie1 = '';
  let instCookie2 = '';
  let stuCookie1 = '';
  let stuCookie2 = '';
  let stu1Id = '';

  beforeEach(async () => {
    await initFreshTestDb();
    const setupRes = await setupPost(
      makeJsonRequest('/api/v1/setup', 'POST', {
        institutionName: 'Core LMS University',
        institutionSlug: 'core-lms',
        institutionType: 'university',
        adminDisplayName: 'Admin',
        adminEmail: 'admin@core.edu',
        adminPassword: 'Password123!',
      }),
    );
    adminCookie = extractSessionCookie(setupRes);

    // Create 2 instructors and 2 students
    await usersPost(
      makeJsonRequest('/api/v1/users', 'POST', { displayName: 'Inst One', email: 'inst1@core.edu', password: 'Password123!', roleKey: 'instructor' }, adminCookie),
    );
    await usersPost(
      makeJsonRequest('/api/v1/users', 'POST', { displayName: 'Inst Two', email: 'inst2@core.edu', password: 'Password123!', roleKey: 'instructor' }, adminCookie),
    );
    const s1 = await usersPost(
      makeJsonRequest('/api/v1/users', 'POST', { displayName: 'Stu One', email: 'stu1@core.edu', password: 'Password123!', roleKey: 'student' }, adminCookie),
    );
    stu1Id = (await s1.json()).user.id;
    await usersPost(
      makeJsonRequest('/api/v1/users', 'POST', { displayName: 'Stu Two', email: 'stu2@core.edu', password: 'Password123!', roleKey: 'student' }, adminCookie),
    );

    instCookie1 = extractSessionCookie(await loginPost(makeJsonRequest('/api/v1/auth/login', 'POST', { email: 'inst1@core.edu', password: 'Password123!' })));
    instCookie2 = extractSessionCookie(await loginPost(makeJsonRequest('/api/v1/auth/login', 'POST', { email: 'inst2@core.edu', password: 'Password123!' })));
    stuCookie1 = extractSessionCookie(await loginPost(makeJsonRequest('/api/v1/auth/login', 'POST', { email: 'stu1@core.edu', password: 'Password123!' })));
    stuCookie2 = extractSessionCookie(await loginPost(makeJsonRequest('/api/v1/auth/login', 'POST', { email: 'stu2@core.edu', password: 'Password123!' })));
  });

  it('runs end-to-end course authoring, enrollment, lesson completion, assignment grading, quiz negative marking, and enforces authorization', async () => {
    // 1. Instructor 1 creates and publishes course
    const cRes = await coursesPost(
      makeJsonRequest('/api/v1/courses', 'POST', {
        code: 'CS-101',
        title: 'Algorithms',
        enrollmentMethod: 'open',
        certificateEligible: true,
      }, instCookie1),
    );
    expect(cRes.status).toBe(201);
    const courseId = (await cRes.json()).course.id;

    // Instructor 2 (unassigned) cannot edit Instructor 1's course
    const unauthorizedEdit = await coursePatch(
      makeJsonRequest(`/api/v1/courses/${courseId}`, 'PATCH', { title: 'Hacked' }, instCookie2),
      { params: Promise.resolve({ courseId }) },
    );
    expect(unauthorizedEdit.status).toBe(403);

    await coursePatch(
      makeJsonRequest(`/api/v1/courses/${courseId}`, 'PATCH', { status: 'published' }, instCookie1),
      { params: Promise.resolve({ courseId }) },
    );

    // Add module + 2 lessons
    const secRes = await sectionPost(
      makeJsonRequest(`/api/v1/courses/${courseId}/sections`, 'POST', { title: 'Graphs', isPublished: true }, instCookie1),
      { params: Promise.resolve({ courseId }) },
    );
    const sectionId = (await secRes.json()).section.id;

    const l1Res = await lessonPost(
      makeJsonRequest(`/api/v1/courses/${courseId}/lessons`, 'POST', { sectionId, title: 'BFS', isPublished: true }, instCookie1),
      { params: Promise.resolve({ courseId }) },
    );
    const lesson1Id = (await l1Res.json()).lesson.id;

    const l2Res = await lessonPost(
      makeJsonRequest(`/api/v1/courses/${courseId}/lessons`, 'POST', { sectionId, title: 'DFS', isPublished: true }, instCookie1),
      { params: Promise.resolve({ courseId }) },
    );
    const lesson2Id = (await l2Res.json()).lesson.id;

    // 2. Student 1 enrolls and completes both lessons -> 100% + auto certificate
    const enrRes = await enrollPost(
      makeJsonRequest(`/api/v1/courses/${courseId}/enrollments`, 'POST', {}, stuCookie1),
      { params: Promise.resolve({ courseId }) },
    );
    expect(enrRes.status).toBe(201);

    const p1 = await progressPost(
      makeJsonRequest(`/api/v1/courses/${courseId}/progress`, 'POST', { lessonId: lesson1Id, completed: true }, stuCookie1),
      { params: Promise.resolve({ courseId }) },
    );
    expect((await p1.json()).progressPercent).toBe(50);

    const p2 = await progressPost(
      makeJsonRequest(`/api/v1/courses/${courseId}/progress`, 'POST', { lessonId: lesson2Id, completed: true }, stuCookie1),
      { params: Promise.resolve({ courseId }) },
    );
    const p2Json = await p2.json();
    expect(p2Json.progressPercent).toBe(100);
    expect(p2Json.issuedCertificateCode).toMatch(/^ACD-/);

    // 3. Assignment submission & grading
    const aRes = await assignPost(
      makeJsonRequest('/api/v1/assignments', 'POST', { courseId, title: 'HW1', maxMarks: 100 }, instCookie1),
    );
    const assignId = (await aRes.json()).assignment.id;

    const sRes = await subPost(
      makeJsonRequest('/api/v1/submissions', 'POST', { assignmentId: assignId, submissionType: 'text', textContent: 'My solution' }, stuCookie1),
    );
    expect(sRes.status).toBe(201);
    const subId = (await sRes.json()).submission.id;

    // Student 2 cannot query Student 1's submissions
    const snoopRes = await subGet(makeJsonRequest(`/api/v1/submissions?userId=${stu1Id}`, 'GET', undefined, stuCookie2));
    expect(snoopRes.status).toBe(403);

    const gradeRes = await subPatch(
      makeJsonRequest('/api/v1/submissions', 'PATCH', { submissionId: subId, score: 88, feedback: 'Well done' }, instCookie1),
    );
    expect(gradeRes.status).toBe(200);

    // 4. Question Bank + Quiz with negative marking
    const bRes = await bankPost(
      makeJsonRequest('/api/v1/question-banks', 'POST', { kind: 'bank', title: 'Algo Bank', courseId }, instCookie1),
    );
    const bankId = (await bRes.json()).bank.id;

    const q1 = await bankPost(
      makeJsonRequest('/api/v1/question-banks', 'POST', {
        kind: 'question',
        bankId,
        questionType: 'mcq',
        prompt: 'BFS uses which data structure?',
        marks: 4,
        negativeMarks: 1,
        configJson: { options: ['Queue', 'Stack'], correctIndex: 0 },
      }, instCookie1),
    );
    const q1Id = (await q1.json()).question.id;

    const q2 = await bankPost(
      makeJsonRequest('/api/v1/question-banks', 'POST', {
        kind: 'question',
        bankId,
        questionType: 'numerical',
        prompt: '2 + 2 = ?',
        marks: 4,
        negativeMarks: 1,
        configJson: { correctNumber: 4, tolerance: 0 },
      }, instCookie1),
    );
    const q2Id = (await q2.json()).question.id;

    const quizRes = await quizPost(
      makeJsonRequest('/api/v1/quizzes', 'POST', {
        courseId,
        title: 'Quiz 1',
        negativeMarkingEnabled: true,
        questionIds: [q1Id, q2Id],
      }, instCookie1),
    );
    const quizId = (await quizRes.json()).quiz.id;

    // Student 1 answers q1 right (+4) and q2 wrong (-1) -> total 3 / 8
    const attRes = await attemptPost(
      makeJsonRequest(`/api/v1/quizzes/${quizId}/attempt`, 'POST', { answers: { [q1Id]: 0, [q2Id]: 5 } }, stuCookie1),
      { params: Promise.resolve({ quizId }) },
    );
    expect(attRes.status).toBe(201);
    const { attempt } = await attRes.json();
    expect(Number(attempt.score)).toBe(3);
    expect(Number(attempt.maxScore)).toBe(8);

    // 5. Gradebook totals reflect both HW1 (88/100) and Quiz 1 (3/8) -> 91/108 = 84.26%
    const gbRes = await gradebookGet(makeJsonRequest(`/api/v1/gradebook?courseId=${courseId}`, 'GET', undefined, instCookie1));
    expect(gbRes.status).toBe(200);
    const gbJson = await gbRes.json();
    expect(gbJson.rows[0].percentage).toBeCloseTo(84.26, 1);
  });
});
