import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { and, eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import {
  enrollments,
  lessonBookmarks,
  lessonNotes,
  lessonProgress,
  lessons,
} from '@/server/db/schema';
import { requireAuth } from '@/server/auth/rbac';
import { isEnrolledOrStaff } from '@/server/courses/access';
import { recordLearningEvent } from '@/server/audit/logger';
import { evaluateCertificateRulesForEnrollment } from '@/server/certificates/issuance';

const progressSchema = z.object({
  lessonId: z.string().uuid(),
  completed: z.boolean().optional(),
  positionSeconds: z.number().int().min(0).optional(),
  timeSpentSeconds: z.number().int().min(0).optional(),
  scormCmiJson: z.record(z.unknown()).optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ courseId: string }> },
) {
  const { courseId } = await context.params;
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;

  const access = await isEnrolledOrStaff(auth.session, courseId);
  if ((!access.isEnrolled && !access.isStaff) || !access.course) {
    return NextResponse.json({ error: 'Active enrollment required to record lesson progress' }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const parsed = progressSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: 'Invalid progress payload' }, { status: 400 });

  const db = getDb();
  const [lesson] = await db
    .select()
    .from(lessons)
    .where(and(eq(lessons.id, parsed.data.lessonId), eq(lessons.courseId, courseId)))
    .limit(1);
  if (!lesson) return NextResponse.json({ error: 'Lesson not found' }, { status: 404 });

  const existing = await db
    .select()
    .from(lessonProgress)
    .where(and(eq(lessonProgress.lessonId, lesson.id), eq(lessonProgress.userId, auth.session.userId)))
    .limit(1);

  const nextStatus = parsed.data.completed ? 'completed' : existing[0]?.status ?? 'in_progress';
  const completedAt = nextStatus === 'completed' ? existing[0]?.completedAt ?? new Date() : null;

  if (existing[0]) {
    await db
      .update(lessonProgress)
      .set({
        status: nextStatus,
        positionSeconds: parsed.data.positionSeconds ?? existing[0].positionSeconds,
        timeSpentSeconds: parsed.data.timeSpentSeconds ?? existing[0].timeSpentSeconds,
        scormCmiJson: parsed.data.scormCmiJson ?? existing[0].scormCmiJson,
        completedAt,
        updatedAt: new Date(),
      })
      .where(eq(lessonProgress.id, existing[0].id));
  } else {
    await db.insert(lessonProgress).values({
      institutionId: access.course.institutionId,
      courseId,
      lessonId: lesson.id,
      userId: auth.session.userId,
      status: nextStatus,
      positionSeconds: parsed.data.positionSeconds ?? 0,
      timeSpentSeconds: parsed.data.timeSpentSeconds ?? 0,
      scormCmiJson: parsed.data.scormCmiJson ?? null,
      completedAt,
    });
  }

  // Recalculate course enrollment progress percentage
  const [publishedLessons, completedRows] = await Promise.all([
    db
      .select({ id: lessons.id })
      .from(lessons)
      .where(and(eq(lessons.courseId, courseId), eq(lessons.isPublished, true))),
    db
      .select({ lessonId: lessonProgress.lessonId })
      .from(lessonProgress)
      .where(
        and(
          eq(lessonProgress.courseId, courseId),
          eq(lessonProgress.userId, auth.session.userId),
          eq(lessonProgress.status, 'completed'),
        ),
      ),
  ]);

  const totalCount = publishedLessons.length;
  const completedCount = completedRows.length;
  const progressPercent = totalCount > 0 ? Math.min(100, Math.round((completedCount / totalCount) * 100)) : 0;
  const isCourseDone = progressPercent >= 100 && totalCount > 0;

  await db
    .update(enrollments)
    .set({
      progressPercent,
      lastLessonId: lesson.id,
      status: isCourseDone ? 'completed' : 'active',
      completedAt: isCourseDone ? new Date() : null,
      updatedAt: new Date(),
    })
    .where(and(eq(enrollments.courseId, courseId), eq(enrollments.userId, auth.session.userId)));

  await recordLearningEvent({
    institutionId: access.course.institutionId,
    userId: auth.session.userId,
    courseId,
    eventType: parsed.data.completed ? 'lesson_completed' : 'lesson_viewed',
    objectType: 'lesson',
    objectId: lesson.id,
    payload: { progressPercent },
  });

  // Automatically evaluate certificate issuance rules on 100% completion
  let issuedCertificateCode: string | null = null;
  if (isCourseDone) {
    issuedCertificateCode = await evaluateCertificateRulesForEnrollment({
      institutionId: access.course.institutionId,
      courseId,
      userId: auth.session.userId,
      courseCertificateEligible: access.course.certificateEligible,
    });
  }

  return NextResponse.json({ progressPercent, completedCount, totalCount, issuedCertificateCode });
}

const noteBookmarkSchema = z.object({
  lessonId: z.string().uuid(),
  bookmark: z.boolean().optional(),
  noteContent: z.string().max(20000).optional(),
});

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ courseId: string }> },
) {
  const { courseId } = await context.params;
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;

  const access = await isEnrolledOrStaff(auth.session, courseId);
  if (!access.isEnrolled && !access.isStaff) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const body = await req.json().catch(() => null);
  const parsed = noteBookmarkSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: 'Invalid payload' }, { status: 400 });

  const db = getDb();
  const [lesson] = await db
    .select({ id: lessons.id })
    .from(lessons)
    .where(and(eq(lessons.id, parsed.data.lessonId), eq(lessons.courseId, courseId)))
    .limit(1);
  if (!lesson) return NextResponse.json({ error: 'Lesson not found in this course' }, { status: 404 });

  if (parsed.data.bookmark !== undefined) {
    if (parsed.data.bookmark) {
      await db
        .insert(lessonBookmarks)
        .values({ lessonId: parsed.data.lessonId, userId: auth.session.userId })
        .onConflictDoNothing();
    } else {
      await db
        .delete(lessonBookmarks)
        .where(and(eq(lessonBookmarks.lessonId, parsed.data.lessonId), eq(lessonBookmarks.userId, auth.session.userId)));
    }
  }

  if (parsed.data.noteContent !== undefined) {
    const existing = await db
      .select({ id: lessonNotes.id })
      .from(lessonNotes)
      .where(and(eq(lessonNotes.lessonId, parsed.data.lessonId), eq(lessonNotes.userId, auth.session.userId)))
      .limit(1);

    if (existing[0]) {
      await db
        .update(lessonNotes)
        .set({ content: parsed.data.noteContent, updatedAt: new Date() })
        .where(eq(lessonNotes.id, existing[0].id));
    } else {
      await db.insert(lessonNotes).values({
        lessonId: parsed.data.lessonId,
        userId: auth.session.userId,
        content: parsed.data.noteContent,
      });
    }
  }

  return NextResponse.json({ ok: true });
}
