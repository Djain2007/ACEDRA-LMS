import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { getDb } from '@/server/db';
import {
  courseCategories,
  courseInstructors,
  courseSections,
  courses,
  enrollments,
  lessons,
} from '@/server/db/schema';
import { hasPermission, requireAuth, requirePermission, resolveTargetInstitutionId } from '@/server/auth/rbac';
import { recordAuditLog } from '@/server/audit/logger';

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;

  const target = resolveTargetInstitutionId(auth.session, req.nextUrl.searchParams.get('institutionId'));
  if (!target.ok) return target.response;

  const scope = req.nextUrl.searchParams.get('scope'); // 'enrolled' | 'teaching' | 'templates' | 'all'
  const db = getDb();

  const [courseRows, myEnrollments, myTeaching, cats] = await Promise.all([
    db
      .select()
      .from(courses)
      .where(and(eq(courses.institutionId, target.institutionId), isNull(courses.deletedAt)))
      .orderBy(desc(courses.createdAt)),
    db
      .select()
      .from(enrollments)
      .where(and(eq(enrollments.institutionId, target.institutionId), eq(enrollments.userId, auth.session.userId))),
    db
      .select()
      .from(courseInstructors)
      .where(and(eq(courseInstructors.institutionId, target.institutionId), eq(courseInstructors.userId, auth.session.userId))),
    db.select().from(courseCategories).where(eq(courseCategories.institutionId, target.institutionId)),
  ]);

  const enrollMap = new Map(myEnrollments.map((e) => [e.courseId, e]));
  const teachSet = new Set(myTeaching.map((t) => t.courseId));
  const catMap = new Map(cats.map((c) => [c.id, c.name]));

  let filtered = courseRows;
  if (scope === 'enrolled') {
    filtered = courseRows.filter((c) => enrollMap.has(c.id));
  } else if (scope === 'teaching') {
    filtered = courseRows.filter((c) => teachSet.has(c.id) || c.createdBy === auth.session.userId);
  } else if (scope === 'templates') {
    filtered = courseRows.filter((c) => c.isTemplate);
  } else {
    const canManageCourses =
      auth.session.isPlatformUser ||
      (await hasPermission(auth.session, 'courses.edit', { institutionId: target.institutionId })) ||
      (await hasPermission(auth.session, 'courses.create', { institutionId: target.institutionId }));
    if (!canManageCourses) {
      filtered = courseRows.filter(
        (c) =>
          (c.status === 'published' && c.visibility !== 'private') ||
          enrollMap.has(c.id) ||
          teachSet.has(c.id) ||
          c.createdBy === auth.session.userId,
      );
    }
  }

  return NextResponse.json({
    courses: filtered.map((c) => ({
      ...c,
      categoryName: c.categoryId ? catMap.get(c.categoryId) ?? null : null,
      myEnrollment: enrollMap.get(c.id) ?? null,
      isTeaching: teachSet.has(c.id) || c.createdBy === auth.session.userId,
    })),
    categories: cats,
  });
}

const createCourseSchema = z.object({
  institutionId: z.string().uuid().optional(),
  code: z.string().min(2).max(40),
  title: z.string().min(2).max(160),
  shortDescription: z.string().max(400).optional(),
  fullDescription: z.string().max(10000).optional(),
  orgUnitId: z.string().uuid().nullable().optional(),
  termId: z.string().uuid().nullable().optional(),
  categoryId: z.string().uuid().nullable().optional(),
  difficulty: z.enum(['beginner', 'intermediate', 'advanced']).default('intermediate'),
  deliveryMode: z.enum(['self_paced', 'instructor_led', 'blended', 'scheduled', 'cohort']).default('instructor_led'),
  enrollmentMethod: z.enum(['open', 'manual', 'approval', 'code']).default('manual'),
  visibility: z.enum(['public', 'institution', 'private']).default('institution'),
  certificateEligible: z.boolean().default(false),
  isTemplate: z.boolean().default(false),
  cloneFromCourseId: z.string().uuid().optional(),
  learningObjectives: z.array(z.string()).default([]),
});

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const parsed = createCourseSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid course payload', details: parsed.error.flatten() }, { status: 400 });
  }

  const auth = await requirePermission(req, 'courses.create', {
    institutionId: parsed.data.institutionId ?? undefined,
  });
  if (!auth.ok) return auth.response;

  const target = resolveTargetInstitutionId(auth.session, parsed.data.institutionId);
  if (!target.ok) return target.response;

  const db = getDb();
  const code = parsed.data.code.trim().toUpperCase();
  const existing = await db
    .select({ id: courses.id })
    .from(courses)
    .where(and(eq(courses.institutionId, target.institutionId), eq(courses.code, code), isNull(courses.deletedAt)))
    .limit(1);

  if (existing.length > 0) {
    return NextResponse.json({ error: 'Course code already exists in this institution' }, { status: 409 });
  }

  const [created] = await db
    .insert(courses)
    .values({
      institutionId: target.institutionId,
      orgUnitId: parsed.data.orgUnitId ?? null,
      termId: parsed.data.termId ?? null,
      categoryId: parsed.data.categoryId ?? null,
      code,
      title: parsed.data.title.trim(),
      shortDescription: parsed.data.shortDescription?.trim() ?? null,
      fullDescription: parsed.data.fullDescription?.trim() ?? null,
      learningObjectives: parsed.data.learningObjectives,
      difficulty: parsed.data.difficulty,
      deliveryMode: parsed.data.deliveryMode,
      enrollmentMethod: parsed.data.enrollmentMethod,
      visibility: parsed.data.visibility,
      certificateEligible: parsed.data.certificateEligible,
      isTemplate: parsed.data.isTemplate,
      status: 'draft',
      createdBy: auth.session.userId,
    })
    .returning();

  await db.insert(courseInstructors).values({
    institutionId: target.institutionId,
    courseId: created!.id,
    userId: auth.session.userId,
    instructorRole: 'instructor',
  });

  // Clone sections & lessons if created from a template/existing course
  if (parsed.data.cloneFromCourseId) {
    const srcSections = await db
      .select()
      .from(courseSections)
      .where(and(eq(courseSections.courseId, parsed.data.cloneFromCourseId), eq(courseSections.institutionId, target.institutionId)));
    const srcLessons = await db
      .select()
      .from(lessons)
      .where(and(eq(lessons.courseId, parsed.data.cloneFromCourseId), eq(lessons.institutionId, target.institutionId)));

    const secIdMap = new Map<string, string>();
    for (const sec of srcSections) {
      const [newSec] = await db
        .insert(courseSections)
        .values({
          institutionId: target.institutionId,
          courseId: created!.id,
          title: sec.title,
          description: sec.description,
          sortOrder: sec.sortOrder,
          isPublished: false,
        })
        .returning({ id: courseSections.id });
      secIdMap.set(sec.id, newSec!.id);
    }

    for (const les of srcLessons) {
      const mappedSecId = secIdMap.get(les.sectionId);
      if (!mappedSecId) continue;
      await db.insert(lessons).values({
        institutionId: target.institutionId,
        courseId: created!.id,
        sectionId: mappedSecId,
        title: les.title,
        lessonType: les.lessonType,
        contentJson: les.contentJson,
        sortOrder: les.sortOrder,
        isPublished: false,
        durationMinutes: les.durationMinutes,
      });
    }
  } else {
    // Create an initial module so authoring can begin immediately
    await db.insert(courseSections).values({
      institutionId: target.institutionId,
      courseId: created!.id,
      title: 'Module 1: Getting Started',
      sortOrder: 1,
      isPublished: true,
    });
  }

  await recordAuditLog({
    institutionId: target.institutionId,
    actorUserId: auth.session.userId,
    action: 'course.created',
    targetType: 'course',
    targetId: created!.id,
    metadata: { code: created!.code },
  });

  return NextResponse.json({ course: created }, { status: 201 });
}
