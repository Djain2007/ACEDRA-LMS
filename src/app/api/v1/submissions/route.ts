import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { and, desc, eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import {
  assignments,
  assignmentSubmissions,
  courses,
  gradeHistory,
  gradeItems,
  grades,
  notifications,
  users,
} from '@/server/db/schema';
import { requireAuth, requirePermission } from '@/server/auth/rbac';
import { isEnrolledOrStaff } from '@/server/courses/access';
import { recordLearningEvent } from '@/server/audit/logger';

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;

  const assignmentId = req.nextUrl.searchParams.get('assignmentId');
  const requestedUserId = req.nextUrl.searchParams.get('userId');
  const db = getDb();

  // Check if requester is staff/grader
  const staffCheck = await requirePermission(req, 'assignments.grade', {
    institutionId: auth.session.institutionId,
  });

  if (!staffCheck.ok) {
    // Student can ONLY view their own submissions; requesting another user's ID is forbidden
    if (requestedUserId && requestedUserId !== auth.session.userId) {
      return NextResponse.json({ error: 'Cannot view another learner submissions' }, { status: 403 });
    }
    const own = await db
      .select({
        submission: assignmentSubmissions,
        assignmentTitle: assignments.title,
        maxMarks: assignments.maxMarks,
        courseTitle: courses.title,
      })
      .from(assignmentSubmissions)
      .innerJoin(assignments, eq(assignmentSubmissions.assignmentId, assignments.id))
      .innerJoin(courses, eq(assignments.courseId, courses.id))
      .where(
        assignmentId
          ? and(eq(assignmentSubmissions.userId, auth.session.userId), eq(assignmentSubmissions.assignmentId, assignmentId))
          : eq(assignmentSubmissions.userId, auth.session.userId),
      )
      .orderBy(desc(assignmentSubmissions.submittedAt));

    return NextResponse.json({
      submissions: own.map((r) => ({
        ...r.submission,
        assignmentTitle: r.assignmentTitle,
        maxMarks: r.maxMarks,
        courseTitle: r.courseTitle,
      })),
    });
  }

  // Staff view scoped strictly to institution
  const rows = await db
    .select({
      submission: assignmentSubmissions,
      assignmentTitle: assignments.title,
      maxMarks: assignments.maxMarks,
      courseTitle: courses.title,
      studentName: users.displayName,
      studentEmail: users.email,
    })
    .from(assignmentSubmissions)
    .innerJoin(assignments, eq(assignmentSubmissions.assignmentId, assignments.id))
    .innerJoin(courses, eq(assignments.courseId, courses.id))
    .innerJoin(users, eq(assignmentSubmissions.userId, users.id))
    .where(
      assignmentId
        ? and(eq(assignmentSubmissions.institutionId, auth.session.institutionId!), eq(assignmentSubmissions.assignmentId, assignmentId))
        : eq(assignmentSubmissions.institutionId, auth.session.institutionId!),
    )
    .orderBy(desc(assignmentSubmissions.submittedAt));

  return NextResponse.json({
    submissions: rows.map((r) => ({
      ...r.submission,
      assignmentTitle: r.assignmentTitle,
      maxMarks: r.maxMarks,
      courseTitle: r.courseTitle,
      studentName: r.studentName,
      studentEmail: r.studentEmail,
    })),
  });
}

const submitSchema = z.object({
  assignmentId: z.string().uuid(),
  submissionType: z.enum(['file', 'text', 'link', 'media']).default('text'),
  textContent: z.string().max(30000).optional(),
  linkUrl: z.string().url().optional(),
  fileIds: z.array(z.string().uuid()).default([]),
});

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;

  const body = await req.json().catch(() => null);
  const parsed = submitSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid submission payload' }, { status: 400 });
  }

  const db = getDb();
  const [assign] = await db.select().from(assignments).where(eq(assignments.id, parsed.data.assignmentId)).limit(1);
  if (!assign || assign.deletedAt) {
    return NextResponse.json({ error: 'Assignment not found' }, { status: 404 });
  }

  const access = await isEnrolledOrStaff(auth.session, assign.courseId);
  if (!access.isEnrolled && !access.isStaff) {
    return NextResponse.json({ error: 'Must be enrolled in course to submit' }, { status: 403 });
  }

  const existing = await db
    .select({ id: assignmentSubmissions.id })
    .from(assignmentSubmissions)
    .where(and(eq(assignmentSubmissions.assignmentId, assign.id), eq(assignmentSubmissions.userId, auth.session.userId)));

  if (existing.length > 0 && !assign.allowResubmission) {
    return NextResponse.json({ error: 'Resubmissions are not permitted for this assignment' }, { status: 400 });
  }

  const isLate = Boolean(assign.dueAt && new Date() > new Date(assign.dueAt));
  if (isLate && !assign.allowLate) {
    return NextResponse.json({ error: 'Late submissions are closed for this assignment' }, { status: 400 });
  }

  const [created] = await db
    .insert(assignmentSubmissions)
    .values({
      institutionId: assign.institutionId,
      assignmentId: assign.id,
      userId: auth.session.userId,
      attemptNumber: existing.length + 1,
      submissionType: parsed.data.submissionType,
      textContent: parsed.data.textContent ?? null,
      linkUrl: parsed.data.linkUrl ?? null,
      fileIds: parsed.data.fileIds,
      status: isLate ? 'late' : 'submitted',
    })
    .returning();

  await recordLearningEvent({
    institutionId: assign.institutionId,
    userId: auth.session.userId,
    courseId: assign.courseId,
    eventType: 'assignment_submitted',
    objectType: 'assignment',
    objectId: assign.id,
    payload: { attemptNumber: created!.attemptNumber, isLate },
  });

  return NextResponse.json({ submission: created }, { status: 201 });
}

const gradeSchema = z.object({
  submissionId: z.string().uuid(),
  score: z.number().min(0),
  feedback: z.string().max(10000).optional(),
  rubricScoresJson: z.record(z.number()).optional(),
});

export async function PATCH(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const parsed = gradeSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: 'Invalid grading payload' }, { status: 400 });

  const db = getDb();
  const [sub] = await db
    .select()
    .from(assignmentSubmissions)
    .where(eq(assignmentSubmissions.id, parsed.data.submissionId))
    .limit(1);
  if (!sub) return NextResponse.json({ error: 'Submission not found' }, { status: 404 });

  const [assign] = await db.select().from(assignments).where(eq(assignments.id, sub.assignmentId)).limit(1);
  if (!assign) return NextResponse.json({ error: 'Assignment not found' }, { status: 404 });

  const auth = await requirePermission(req, 'assignments.grade', {
    institutionId: assign.institutionId,
    courseId: assign.courseId,
  });
  if (!auth.ok) return auth.response;

  await db
    .update(assignmentSubmissions)
    .set({
      score: String(parsed.data.score),
      feedback: parsed.data.feedback ?? null,
      rubricScoresJson: parsed.data.rubricScoresJson ?? null,
      status: 'graded',
      gradedBy: auth.session.userId,
      gradedAt: new Date(),
    })
    .where(eq(assignmentSubmissions.id, sub.id));

  // Sync to Gradebook + Grade History
  let [item] = await db
    .select()
    .from(gradeItems)
    .where(and(eq(gradeItems.courseId, assign.courseId), eq(gradeItems.sourceId, assign.id)))
    .limit(1);
  if (!item) {
    [item] = await db
      .insert(gradeItems)
      .values({
        institutionId: assign.institutionId,
        courseId: assign.courseId,
        sourceType: 'assignment',
        sourceId: assign.id,
        title: assign.title,
        maxPoints: assign.maxMarks,
      })
      .returning();
  }

  const [existingGrade] = await db
    .select()
    .from(grades)
    .where(and(eq(grades.gradeItemId, item!.id), eq(grades.userId, sub.userId)))
    .limit(1);

  if (existingGrade) {
    await db
      .update(grades)
      .set({
        score: String(parsed.data.score),
        feedback: parsed.data.feedback ?? null,
        gradedBy: auth.session.userId,
        updatedAt: new Date(),
      })
      .where(eq(grades.id, existingGrade.id));
    await db.insert(gradeHistory).values({
      gradeId: existingGrade.id,
      previousScore: existingGrade.score,
      newScore: String(parsed.data.score),
      reason: 'Assignment graded',
      changedBy: auth.session.userId,
    });
  } else {
    const [newGrade] = await db
      .insert(grades)
      .values({
        institutionId: assign.institutionId,
        courseId: assign.courseId,
        gradeItemId: item!.id,
        userId: sub.userId,
        score: String(parsed.data.score),
        feedback: parsed.data.feedback ?? null,
        gradedBy: auth.session.userId,
      })
      .returning();
    await db.insert(gradeHistory).values({
      gradeId: newGrade!.id,
      previousScore: null,
      newScore: String(parsed.data.score),
      reason: 'Initial assignment grade',
      changedBy: auth.session.userId,
    });
  }

  await db.insert(notifications).values({
    institutionId: assign.institutionId,
    userId: sub.userId,
    category: 'grade',
    title: 'Assignment Graded',
    body: `Your submission for "${assign.title}" received ${parsed.data.score}/${assign.maxMarks}.`,
    linkUrl: '/learn/grades',
  });

  return NextResponse.json({ ok: true });
}
