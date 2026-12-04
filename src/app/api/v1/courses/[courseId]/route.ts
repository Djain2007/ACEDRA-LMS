import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { and, asc, eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import {
  announcements,
  courseInstructors,
  courseSections,
  courses,
  enrollments,
  lessonBookmarks,
  lessonNotes,
  lessonProgress,
  lessons,
  users,
} from '@/server/db/schema';
import { requireAuth, requirePermission } from '@/server/auth/rbac';
import { canManageCourse, isEnrolledOrStaff } from '@/server/courses/access';
import { recordAuditLog } from '@/server/audit/logger';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ courseId: string }> },
) {
  const { courseId } = await context.params;
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;

  const access = await isEnrolledOrStaff(auth.session, courseId);
  if (!access.allowed || !access.course) {
    return NextResponse.json({ error: 'Course not found or access denied' }, { status: 403 });
  }

  const db = getDb();
  const [sections, lessonRows, instructors, progressRows, bookmarkRows, noteRows, announcementRows, myEnrollment] =
    await Promise.all([
      db.select().from(courseSections).where(eq(courseSections.courseId, courseId)).orderBy(asc(courseSections.sortOrder)),
      db.select().from(lessons).where(eq(lessons.courseId, courseId)).orderBy(asc(lessons.sortOrder)),
      db
        .select({
          userId: users.id,
          displayName: users.displayName,
          email: users.email,
          instructorRole: courseInstructors.instructorRole,
        })
        .from(courseInstructors)
        .innerJoin(users, eq(courseInstructors.userId, users.id))
        .where(eq(courseInstructors.courseId, courseId)),
      db
        .select()
        .from(lessonProgress)
        .where(and(eq(lessonProgress.courseId, courseId), eq(lessonProgress.userId, auth.session.userId))),
      db.select().from(lessonBookmarks).where(eq(lessonBookmarks.userId, auth.session.userId)),
      db.select().from(lessonNotes).where(eq(lessonNotes.userId, auth.session.userId)),
      db.select().from(announcements).where(eq(announcements.courseId, courseId)),
      db
        .select()
        .from(enrollments)
        .where(and(eq(enrollments.courseId, courseId), eq(enrollments.userId, auth.session.userId)))
        .limit(1),
    ]);

  const progressMap = new Map(progressRows.map((p) => [p.lessonId, p]));
  const bookmarkSet = new Set(bookmarkRows.map((b) => b.lessonId));
  const noteMap = new Map(noteRows.map((n) => [n.lessonId, n.content]));

  const previewAsStudent = req.nextUrl.searchParams.get('preview') === 'student';
  const showAllDrafts = access.isStaff && !previewAsStudent;

  const visibleSections = showAllDrafts ? sections : sections.filter((s) => s.isPublished);
  const visibleLessons = showAllDrafts ? lessonRows : lessonRows.filter((l) => l.isPublished);

  return NextResponse.json({
    course: access.course,
    isStaff: access.isStaff,
    isEnrolled: access.isEnrolled,
    enrollment: myEnrollment[0] ?? null,
    instructors,
    announcements: announcementRows,
    sections: visibleSections.map((s) => ({
      ...s,
      lessons: visibleLessons
        .filter((l) => l.sectionId === s.id)
        .map((l) => ({
          ...l,
          progress: progressMap.get(l.id) ?? null,
          bookmarked: bookmarkSet.has(l.id),
          note: noteMap.get(l.id) ?? '',
        })),
    })),
  });
}

const patchCourseSchema = z.object({
  title: z.string().min(2).max(160).optional(),
  shortDescription: z.string().max(400).nullable().optional(),
  fullDescription: z.string().max(10000).nullable().optional(),
  status: z.enum(['draft', 'published', 'archived']).optional(),
  visibility: z.enum(['public', 'institution', 'private']).optional(),
  enrollmentMethod: z.enum(['open', 'manual', 'approval', 'code']).optional(),
  difficulty: z.enum(['beginner', 'intermediate', 'advanced']).optional(),
  certificateEligible: z.boolean().optional(),
  isTemplate: z.boolean().optional(),
  learningObjectives: z.array(z.string()).optional(),
  completionRule: z
    .object({
      requireAllLessons: z.boolean(),
      minProgressPercent: z.number().int().min(0).max(100),
      requireQuizPass: z.boolean(),
    })
    .optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ courseId: string }> },
) {
  const { courseId } = await context.params;
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;

  const check = await canManageCourse(auth.session, courseId);
  if (!check.allowed || !check.course) {
    return NextResponse.json({ error: 'Not authorized to edit this course' }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const parsed = patchCourseSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid course update payload' }, { status: 400 });
  }

  if (parsed.data.status === 'published') {
    const pubPerm = await requirePermission(req, 'courses.publish', {
      institutionId: check.course.institutionId,
      courseId,
    });
    if (!pubPerm.ok) return pubPerm.response;
  }

  const db = getDb();
  await db
    .update(courses)
    .set({
      ...(parsed.data.title ? { title: parsed.data.title.trim() } : {}),
      ...(parsed.data.shortDescription !== undefined ? { shortDescription: parsed.data.shortDescription } : {}),
      ...(parsed.data.fullDescription !== undefined ? { fullDescription: parsed.data.fullDescription } : {}),
      ...(parsed.data.status ? { status: parsed.data.status } : {}),
      ...(parsed.data.visibility ? { visibility: parsed.data.visibility } : {}),
      ...(parsed.data.enrollmentMethod ? { enrollmentMethod: parsed.data.enrollmentMethod } : {}),
      ...(parsed.data.difficulty ? { difficulty: parsed.data.difficulty } : {}),
      ...(parsed.data.certificateEligible !== undefined ? { certificateEligible: parsed.data.certificateEligible } : {}),
      ...(parsed.data.isTemplate !== undefined ? { isTemplate: parsed.data.isTemplate } : {}),
      ...(parsed.data.learningObjectives ? { learningObjectives: parsed.data.learningObjectives } : {}),
      ...(parsed.data.completionRule ? { completionRule: parsed.data.completionRule } : {}),
      updatedAt: new Date(),
    })
    .where(eq(courses.id, courseId));

  await recordAuditLog({
    institutionId: check.course.institutionId,
    actorUserId: auth.session.userId,
    action: 'course.updated',
    targetType: 'course',
    targetId: courseId,
  });

  return NextResponse.json({ ok: true });
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ courseId: string }> },
) {
  const { courseId } = await context.params;
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;

  const check = await canManageCourse(auth.session, courseId);
  if (!check.allowed || !check.course) {
    return NextResponse.json({ error: 'Not authorized to delete this course' }, { status: 403 });
  }

  const delPerm = await requirePermission(req, 'courses.delete', {
    institutionId: check.course.institutionId,
    courseId,
  });
  if (!delPerm.ok) return delPerm.response;

  const db = getDb();
  await db.update(courses).set({ deletedAt: new Date(), status: 'archived' }).where(eq(courses.id, courseId));

  return NextResponse.json({ ok: true });
}
