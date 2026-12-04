import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { getDb } from '@/server/db';
import {
  courses,
  enrollments,
  gradeItems,
  questions,
  quizAnswers,
  quizAttempts,
  quizQuestions,
  quizzes,
  users,
} from '@/server/db/schema';
import { requireAuth, requirePermission, resolveTargetInstitutionId } from '@/server/auth/rbac';
import { canManageCourse, isEnrolledOrStaff } from '@/server/courses/access';
import { requireModuleEnabled } from '@/server/modules/registry';

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;

  const target = resolveTargetInstitutionId(auth.session);
  if (!target.ok) return target.response;

  const modBlocked = await requireModuleEnabled(target.institutionId, 'quizzes');
  if (modBlocked) return modBlocked;

  const quizId = req.nextUrl.searchParams.get('quizId');
  const db = getDb();

  if (quizId) {
    const [quiz] = await db
      .select()
      .from(quizzes)
      .where(and(eq(quizzes.id, quizId), eq(quizzes.institutionId, target.institutionId), isNull(quizzes.deletedAt)))
      .limit(1);
    if (!quiz) return NextResponse.json({ error: 'Quiz not found' }, { status: 404 });

    const access = await isEnrolledOrStaff(auth.session, quiz.courseId);
    if (!access.isStaff && (!access.isEnrolled || !quiz.isPublished)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const qLinks = await db
      .select({ question: questions, sortOrder: quizQuestions.sortOrder, marksOverride: quizQuestions.marksOverride })
      .from(quizQuestions)
      .innerJoin(questions, eq(quizQuestions.questionId, questions.id))
      .where(eq(quizQuestions.quizId, quiz.id));

    const myAttempts = await db
      .select()
      .from(quizAttempts)
      .where(and(eq(quizAttempts.quizId, quiz.id), eq(quizAttempts.userId, auth.session.userId)))
      .orderBy(desc(quizAttempts.attemptNumber));

    const isStaff = access.isStaff;

    return NextResponse.json({
      quiz,
      questions: qLinks.map((ql) => ({
        id: ql.question.id,
        questionType: ql.question.questionType,
        prompt: ql.question.prompt,
        marks: ql.marksOverride ?? ql.question.marks,
        negativeMarks: ql.question.negativeMarks,
        configJson: isStaff
          ? ql.question.configJson
          : sanitizeQuestionConfigForStudent(ql.question.questionType, ql.question.configJson),
      })),
      attempts: myAttempts,
    });
  }

  const [allQuizzes, instCourses, myEnrollments, myAttempts] = await Promise.all([
    db.select().from(quizzes).where(and(eq(quizzes.institutionId, target.institutionId), isNull(quizzes.deletedAt))),
    db.select({ id: courses.id, title: courses.title, code: courses.code }).from(courses).where(eq(courses.institutionId, target.institutionId)),
    db.select({ courseId: enrollments.courseId }).from(enrollments).where(eq(enrollments.userId, auth.session.userId)),
    db.select().from(quizAttempts).where(eq(quizAttempts.userId, auth.session.userId)),
  ]);

  const courseMap = new Map(instCourses.map((c) => [c.id, c]));
  const enrolledSet = new Set(myEnrollments.map((e) => e.courseId));
  const staffCheck = await requirePermission(req, 'quizzes.manage', { institutionId: target.institutionId });
  const visible = staffCheck.ok ? allQuizzes : allQuizzes.filter((q) => q.isPublished && enrolledSet.has(q.courseId));

  const pendingManualAttempts: Array<{
    attemptId: string;
    quizId: string;
    quizTitle: string;
    studentName: string;
    studentEmail: string;
    submittedAt: Date | null;
    answers: Array<{ questionId: string; prompt: string; marks: string; responseJson: unknown }>;
  }> = [];

  if (staffCheck.ok && req.nextUrl.searchParams.get('includePendingGrading') === 'true') {
    const submittedAttempts = await db
      .select({
        attempt: quizAttempts,
        quizTitle: quizzes.title,
        studentName: users.displayName,
        studentEmail: users.email,
      })
      .from(quizAttempts)
      .innerJoin(quizzes, eq(quizAttempts.quizId, quizzes.id))
      .innerJoin(users, eq(quizAttempts.userId, users.id))
      .where(and(eq(quizAttempts.institutionId, target.institutionId), eq(quizAttempts.status, 'submitted')));

    for (const row of submittedAttempts) {
      const manualAnswers = await db
        .select({
          questionId: quizAnswers.questionId,
          prompt: questions.prompt,
          marks: questions.marks,
          responseJson: quizAnswers.responseJson,
          needsManualGrading: quizAnswers.needsManualGrading,
        })
        .from(quizAnswers)
        .innerJoin(questions, eq(quizAnswers.questionId, questions.id))
        .where(and(eq(quizAnswers.attemptId, row.attempt.id), eq(quizAnswers.needsManualGrading, true)));

      if (manualAnswers.length > 0) {
        pendingManualAttempts.push({
          attemptId: row.attempt.id,
          quizId: row.attempt.quizId,
          quizTitle: row.quizTitle,
          studentName: row.studentName,
          studentEmail: row.studentEmail,
          submittedAt: row.attempt.submittedAt,
          answers: manualAnswers.map((a) => ({
            questionId: a.questionId,
            prompt: a.prompt,
            marks: a.marks,
            responseJson: a.responseJson,
          })),
        });
      }
    }
  }

  return NextResponse.json({
    quizzes: visible.map((q) => ({
      ...q,
      course: courseMap.get(q.courseId) ?? null,
      myAttempts: myAttempts.filter((a) => a.quizId === q.id),
    })),
    pendingManualAttempts,
  });
}

function sanitizeQuestionConfigForStudent(type: string, cfg: Record<string, unknown>): Record<string, unknown> {
  const safe: Record<string, unknown> = {};
  if (Array.isArray(cfg.options)) safe.options = cfg.options;
  if (Array.isArray(cfg.items)) safe.items = cfg.items;
  if (Array.isArray(cfg.leftItems)) safe.leftItems = cfg.leftItems;
  if (Array.isArray(cfg.rightItems)) safe.rightItems = cfg.rightItems;
  if (type === 'true_false') safe.options = ['True', 'False'];
  return safe;
}

const createQuizSchema = z.object({
  courseId: z.string().uuid(),
  title: z.string().min(2).max(160),
  description: z.string().max(2000).optional(),
  timeLimitMinutes: z.number().int().min(1).max(600).nullable().optional(),
  maxAttempts: z.number().int().min(1).max(100).default(1),
  passMarksPercent: z.number().min(0).max(100).default(50),
  randomizeQuestions: z.boolean().default(false),
  randomizeOptions: z.boolean().default(false),
  negativeMarkingEnabled: z.boolean().default(false),
  questionIds: z.array(z.string().uuid()).default([]),
});

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const parsed = createQuizSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid quiz payload', details: parsed.error.flatten() }, { status: 400 });
  }

  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;

  const check = await canManageCourse(auth.session, parsed.data.courseId);
  if (!check.allowed || !check.course) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const modBlocked = await requireModuleEnabled(check.course.institutionId, 'quizzes');
  if (modBlocked) return modBlocked;

  const db = getDb();
  const [created] = await db
    .insert(quizzes)
    .values({
      institutionId: check.course.institutionId,
      courseId: check.course.id,
      title: parsed.data.title.trim(),
      description: parsed.data.description?.trim() ?? null,
      timeLimitMinutes: parsed.data.timeLimitMinutes ?? null,
      maxAttempts: parsed.data.maxAttempts,
      passMarksPercent: String(parsed.data.passMarksPercent),
      randomizeQuestions: parsed.data.randomizeQuestions,
      randomizeOptions: parsed.data.randomizeOptions,
      negativeMarkingEnabled: parsed.data.negativeMarkingEnabled,
    })
    .returning();

  let totalMarks = 0;
  for (let i = 0; i < parsed.data.questionIds.length; i++) {
    const qId = parsed.data.questionIds[i]!;
    const [q] = await db
      .select({ marks: questions.marks })
      .from(questions)
      .where(and(eq(questions.id, qId), eq(questions.institutionId, check.course.institutionId)))
      .limit(1);
    if (!q) continue;
    totalMarks += Number(q.marks);
    await db.insert(quizQuestions).values({
      quizId: created!.id,
      questionId: qId,
      sortOrder: i + 1,
    });
  }

  await db.insert(gradeItems).values({
    institutionId: check.course.institutionId,
    courseId: check.course.id,
    sourceType: 'quiz',
    sourceId: created!.id,
    title: created!.title,
    maxPoints: String(Math.max(1, totalMarks)),
  });

  return NextResponse.json({ quiz: created }, { status: 201 });
}
