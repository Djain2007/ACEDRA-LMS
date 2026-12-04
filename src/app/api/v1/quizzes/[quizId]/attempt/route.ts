import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { and, eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import {
  gradeHistory,
  gradeItems,
  grades,
  questions,
  quizAnswers,
  quizAttempts,
  quizQuestions,
  quizzes,
} from '@/server/db/schema';
import { hasPermission, requireAuth } from '@/server/auth/rbac';
import { isEnrolledOrStaff } from '@/server/courses/access';
import { recordLearningEvent } from '@/server/audit/logger';
import { gradeQuestionResponse } from '@/server/assessments/grading';
import { requireModuleEnabled } from '@/server/modules/registry';

const submitAttemptSchema = z.object({
  answers: z.record(z.unknown()),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ quizId: string }> },
) {
  const { quizId } = await context.params;
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;

  const db = getDb();
  const [quiz] = await db.select().from(quizzes).where(eq(quizzes.id, quizId)).limit(1);
  if (!quiz || quiz.deletedAt) return NextResponse.json({ error: 'Quiz not found' }, { status: 404 });

  const modBlocked = await requireModuleEnabled(quiz.institutionId, 'quizzes');
  if (modBlocked) return modBlocked;

  const access = await isEnrolledOrStaff(auth.session, quiz.courseId);
  if (!access.isEnrolled && !access.isStaff) {
    return NextResponse.json({ error: 'Not enrolled in course' }, { status: 403 });
  }
  if (!access.isStaff) {
    if (!quiz.isPublished) {
      return NextResponse.json({ error: 'Quiz is not published yet' }, { status: 403 });
    }
    const now = new Date();
    if (quiz.availableFrom && new Date(quiz.availableFrom) > now) {
      return NextResponse.json({ error: 'Quiz is not open yet' }, { status: 403 });
    }
    if (quiz.availableUntil && new Date(quiz.availableUntil) < now) {
      return NextResponse.json({ error: 'Quiz submission window has closed' }, { status: 403 });
    }
  }

  const prevAttempts = await db
    .select()
    .from(quizAttempts)
    .where(and(eq(quizAttempts.quizId, quizId), eq(quizAttempts.userId, auth.session.userId)));

  if (prevAttempts.length >= quiz.maxAttempts) {
    return NextResponse.json({ error: 'Maximum quiz attempts reached' }, { status: 400 });
  }

  const body = await req.json().catch(() => null);
  const parsed = submitAttemptSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: 'Invalid quiz answers payload' }, { status: 400 });

  const qLinks = await db
    .select({ question: questions, marksOverride: quizQuestions.marksOverride })
    .from(quizQuestions)
    .innerJoin(questions, eq(quizQuestions.questionId, questions.id))
    .where(eq(quizQuestions.quizId, quizId));

  let totalScore = 0;
  let maxScore = 0;
  let needsManual = false;

  const gradedItems: Array<{
    questionId: string;
    response: unknown;
    isCorrect: boolean | null;
    marksAwarded: number;
    needsManualGrading: boolean;
  }> = [];

  for (const ql of qLinks) {
    const qMax = ql.marksOverride ? Number(ql.marksOverride) : Number(ql.question.marks);
    maxScore += qMax;
    const res = parsed.data.answers[ql.question.id];
    const graded = gradeQuestionResponse(
      ql.question,
      res,
      ql.marksOverride ? Number(ql.marksOverride) : null,
      quiz.negativeMarkingEnabled,
    );
    totalScore += graded.marksAwarded;
    if (graded.needsManualGrading) needsManual = true;
    gradedItems.push({ questionId: ql.question.id, response: res ?? null, ...graded });
  }

  totalScore = Math.max(0, Number(totalScore.toFixed(2)));
  const pct = maxScore > 0 ? (totalScore / maxScore) * 100 : 0;
  const passed = pct >= Number(quiz.passMarksPercent);

  const [attempt] = await db
    .insert(quizAttempts)
    .values({
      institutionId: quiz.institutionId,
      quizId,
      userId: auth.session.userId,
      attemptNumber: prevAttempts.length + 1,
      status: needsManual ? 'submitted' : 'graded',
      score: String(totalScore),
      maxScore: String(maxScore),
      passed,
      submittedAt: new Date(),
    })
    .returning();

  for (const item of gradedItems) {
    await db.insert(quizAnswers).values({
      attemptId: attempt!.id,
      questionId: item.questionId,
      responseJson: item.response,
      isCorrect: item.isCorrect,
      marksAwarded: String(item.marksAwarded),
      needsManualGrading: item.needsManualGrading,
    });
  }

  // Sync to gradebook
  const [gItem] = await db
    .select()
    .from(gradeItems)
    .where(and(eq(gradeItems.courseId, quiz.courseId), eq(gradeItems.sourceId, quiz.id)))
    .limit(1);

  if (gItem) {
    const [existingGrade] = await db
      .select()
      .from(grades)
      .where(and(eq(grades.gradeItemId, gItem.id), eq(grades.userId, auth.session.userId)))
      .limit(1);
    if (existingGrade) {
      await db
        .update(grades)
        .set({ score: String(totalScore), updatedAt: new Date() })
        .where(eq(grades.id, existingGrade.id));
      await db.insert(gradeHistory).values({
        gradeId: existingGrade.id,
        previousScore: existingGrade.score,
        newScore: String(totalScore),
        reason: `Quiz attempt #${attempt!.attemptNumber}`,
        changedBy: auth.session.userId,
      });
    } else {
      const [ng] = await db
        .insert(grades)
        .values({
          institutionId: quiz.institutionId,
          courseId: quiz.courseId,
          gradeItemId: gItem.id,
          userId: auth.session.userId,
          score: String(totalScore),
        })
        .returning();
      await db.insert(gradeHistory).values({
        gradeId: ng!.id,
        previousScore: null,
        newScore: String(totalScore),
        reason: `Quiz attempt #${attempt!.attemptNumber}`,
        changedBy: auth.session.userId,
      });
    }
  }

  await recordLearningEvent({
    institutionId: quiz.institutionId,
    userId: auth.session.userId,
    courseId: quiz.courseId,
    eventType: 'quiz_attempted',
    objectType: 'quiz',
    objectId: quiz.id,
    payload: { score: totalScore, maxScore, passed },
  });

  return NextResponse.json({ attempt, answers: gradedItems }, { status: 201 });
}

const manualGradeSchema = z.object({
  attemptId: z.string().uuid(),
  scores: z.array(
    z.object({
      questionId: z.string().uuid(),
      marksAwarded: z.number().min(0).max(1000),
      feedback: z.string().max(1000).optional(),
    }),
  ),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ quizId: string }> },
) {
  const { quizId } = await context.params;
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;

  const db = getDb();
  const [quiz] = await db.select().from(quizzes).where(eq(quizzes.id, quizId)).limit(1);
  if (!quiz || quiz.deletedAt) return NextResponse.json({ error: 'Quiz not found' }, { status: 404 });

  const scope = { institutionId: quiz.institutionId, courseId: quiz.courseId };
  const canGradeQuiz =
    (await hasPermission(auth.session, 'quizzes.grade', scope)) ||
    (await hasPermission(auth.session, 'assignments.grade', scope));
  if (!canGradeQuiz) {
    return NextResponse.json({ error: 'Missing required permission: quizzes.grade' }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const parsed = manualGradeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid manual quiz grading payload' }, { status: 400 });
  }

  const [attempt] = await db
    .select()
    .from(quizAttempts)
    .where(and(eq(quizAttempts.id, parsed.data.attemptId), eq(quizAttempts.quizId, quizId)))
    .limit(1);
  if (!attempt) return NextResponse.json({ error: 'Quiz attempt not found' }, { status: 404 });

  for (const s of parsed.data.scores) {
    await db
      .update(quizAnswers)
      .set({
        marksAwarded: String(s.marksAwarded),
        needsManualGrading: false,
        feedback: s.feedback?.trim() ?? null,
      })
      .where(and(eq(quizAnswers.attemptId, attempt.id), eq(quizAnswers.questionId, s.questionId)));
  }

  const allAnswers = await db
    .select()
    .from(quizAnswers)
    .where(eq(quizAnswers.attemptId, attempt.id));

  const newTotal = Number(
    allAnswers.reduce((sum, a) => sum + Number(a.marksAwarded ?? 0), 0).toFixed(2),
  );
  const maxScore = Number(attempt.maxScore ?? 100) || 100;
  const pct = (newTotal / maxScore) * 100;
  const passed = pct >= Number(quiz.passMarksPercent);
  const anyStillManual = allAnswers.some((a) => a.needsManualGrading);

  const [updatedAttempt] = await db
    .update(quizAttempts)
    .set({
      score: String(newTotal),
      passed,
      status: anyStillManual ? 'submitted' : 'graded',
    })
    .where(eq(quizAttempts.id, attempt.id))
    .returning();

  const [gItem] = await db
    .select()
    .from(gradeItems)
    .where(and(eq(gradeItems.courseId, quiz.courseId), eq(gradeItems.sourceId, quiz.id)))
    .limit(1);

  if (gItem) {
    const [existingGrade] = await db
      .select()
      .from(grades)
      .where(and(eq(grades.gradeItemId, gItem.id), eq(grades.userId, attempt.userId)))
      .limit(1);
    if (existingGrade) {
      await db
        .update(grades)
        .set({ score: String(newTotal), gradedBy: auth.session.userId, updatedAt: new Date() })
        .where(eq(grades.id, existingGrade.id));
      await db.insert(gradeHistory).values({
        gradeId: existingGrade.id,
        previousScore: existingGrade.score,
        newScore: String(newTotal),
        reason: 'Manual quiz essay grading',
        changedBy: auth.session.userId,
      });
    } else {
      await db.insert(grades).values({
        institutionId: quiz.institutionId,
        courseId: quiz.courseId,
        gradeItemId: gItem.id,
        userId: attempt.userId,
        score: String(newTotal),
        gradedBy: auth.session.userId,
      });
    }
  }

  return NextResponse.json({ attempt: updatedAttempt, answers: allAnswers });
}
