import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { and, eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { courseSections, lessonVersions, lessons } from '@/server/db/schema';
import { requireAuth } from '@/server/auth/rbac';
import { canManageCourse } from '@/server/courses/access';

const LESSON_TYPES = [
  'rich_text',
  'video',
  'audio',
  'pdf',
  'presentation',
  'resource',
  'external_link',
  'embed',
  'quiz',
  'assignment',
  'discussion',
  'interactive',
  'live_session',
  'scorm',
  'lti',
] as const;

const createLessonSchema = z.object({
  sectionId: z.string().uuid(),
  title: z.string().min(1).max(160),
  lessonType: z.enum(LESSON_TYPES).default('rich_text'),
  contentJson: z.record(z.unknown()).default({}),
  durationMinutes: z.number().int().min(1).max(600).optional(),
  isPublished: z.boolean().default(false),
  isRequired: z.boolean().default(true),
  allowDownload: z.boolean().default(true),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ courseId: string }> },
) {
  const { courseId } = await context.params;
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;

  const check = await canManageCourse(auth.session, courseId);
  if (!check.allowed || !check.course) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const body = await req.json().catch(() => null);
  const parsed = createLessonSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: 'Invalid lesson payload' }, { status: 400 });

  const db = getDb();
  const [section] = await db
    .select({ id: courseSections.id })
    .from(courseSections)
    .where(and(eq(courseSections.id, parsed.data.sectionId), eq(courseSections.courseId, courseId)))
    .limit(1);
  if (!section) {
    return NextResponse.json({ error: 'Section does not belong to this course' }, { status: 400 });
  }

  const existing = await db.select({ id: lessons.id }).from(lessons).where(eq(lessons.sectionId, parsed.data.sectionId));

  const [created] = await db
    .insert(lessons)
    .values({
      institutionId: check.course.institutionId,
      courseId,
      sectionId: parsed.data.sectionId,
      title: parsed.data.title.trim(),
      lessonType: parsed.data.lessonType,
      contentJson: parsed.data.contentJson,
      sortOrder: existing.length + 1,
      isPublished: parsed.data.isPublished,
      isRequired: parsed.data.isRequired,
      durationMinutes: parsed.data.durationMinutes ?? null,
      allowDownload: parsed.data.allowDownload,
      versionNumber: 1,
    })
    .returning();

  await db.insert(lessonVersions).values({
    lessonId: created!.id,
    versionNumber: 1,
    title: created!.title,
    contentJson: created!.contentJson,
    createdBy: auth.session.userId,
  });

  return NextResponse.json({ lesson: created }, { status: 201 });
}

const reorderLessonsSchema = z.object({
  sectionId: z.string().uuid(),
  orderedIds: z.array(z.string().uuid()),
});

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ courseId: string }> },
) {
  const { courseId } = await context.params;
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;

  const check = await canManageCourse(auth.session, courseId);
  if (!check.allowed) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const body = await req.json().catch(() => null);
  const parsed = reorderLessonsSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: 'Invalid reorder payload' }, { status: 400 });

  const db = getDb();
  const [section] = await db
    .select({ id: courseSections.id })
    .from(courseSections)
    .where(and(eq(courseSections.id, parsed.data.sectionId), eq(courseSections.courseId, courseId)))
    .limit(1);
  if (!section) {
    return NextResponse.json({ error: 'Section does not belong to this course' }, { status: 400 });
  }

  for (let i = 0; i < parsed.data.orderedIds.length; i++) {
    await db
      .update(lessons)
      .set({ sectionId: parsed.data.sectionId, sortOrder: i + 1, updatedAt: new Date() })
      .where(and(eq(lessons.id, parsed.data.orderedIds[i]!), eq(lessons.courseId, courseId)));
  }

  return NextResponse.json({ ok: true });
}

const patchLessonSchema = z.object({
  lessonId: z.string().uuid(),
  title: z.string().min(1).max(160).optional(),
  lessonType: z.enum(LESSON_TYPES).optional(),
  contentJson: z.record(z.unknown()).optional(),
  isPublished: z.boolean().optional(),
  isRequired: z.boolean().optional(),
  durationMinutes: z.number().int().nullable().optional(),
  allowDownload: z.boolean().optional(),
  createVersionSnapshot: z.boolean().optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ courseId: string }> },
) {
  const { courseId } = await context.params;
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;

  const check = await canManageCourse(auth.session, courseId);
  if (!check.allowed) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const body = await req.json().catch(() => null);
  const parsed = patchLessonSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: 'Invalid lesson update' }, { status: 400 });

  const db = getDb();
  const [current] = await db
    .select()
    .from(lessons)
    .where(and(eq(lessons.id, parsed.data.lessonId), eq(lessons.courseId, courseId)))
    .limit(1);
  if (!current) return NextResponse.json({ error: 'Lesson not found' }, { status: 404 });

  const nextVersion = parsed.data.createVersionSnapshot ? current.versionNumber + 1 : current.versionNumber;
  const nextTitle = parsed.data.title?.trim() ?? current.title;
  const nextContent = parsed.data.contentJson ?? current.contentJson;

  await db
    .update(lessons)
    .set({
      title: nextTitle,
      lessonType: parsed.data.lessonType ?? current.lessonType,
      contentJson: nextContent,
      isPublished: parsed.data.isPublished ?? current.isPublished,
      isRequired: parsed.data.isRequired ?? current.isRequired,
      durationMinutes: parsed.data.durationMinutes !== undefined ? parsed.data.durationMinutes : current.durationMinutes,
      allowDownload: parsed.data.allowDownload ?? current.allowDownload,
      versionNumber: nextVersion,
      updatedAt: new Date(),
    })
    .where(eq(lessons.id, current.id));

  if (parsed.data.createVersionSnapshot) {
    await db.insert(lessonVersions).values({
      lessonId: current.id,
      versionNumber: nextVersion,
      title: nextTitle,
      contentJson: nextContent,
      createdBy: auth.session.userId,
    });
  }

  return NextResponse.json({ ok: true, versionNumber: nextVersion });
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ courseId: string }> },
) {
  const { courseId } = await context.params;
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;

  const check = await canManageCourse(auth.session, courseId);
  if (!check.allowed) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const lessonId = req.nextUrl.searchParams.get('lessonId');
  if (!lessonId) return NextResponse.json({ error: 'lessonId required' }, { status: 400 });

  const db = getDb();
  await db.delete(lessons).where(and(eq(lessons.id, lessonId), eq(lessons.courseId, courseId)));
  return NextResponse.json({ ok: true });
}
