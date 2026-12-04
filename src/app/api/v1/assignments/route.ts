import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { getDb } from '@/server/db';
import {
  assignments,
  courses,
  enrollments,
  gradeItems,
  rubricCriteria,
  rubrics,
} from '@/server/db/schema';
import { requireAuth, requirePermission, resolveTargetInstitutionId } from '@/server/auth/rbac';
import { canManageCourse } from '@/server/courses/access';
import { requireModuleEnabled } from '@/server/modules/registry';

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;

  const target = resolveTargetInstitutionId(auth.session);
  if (!target.ok) return target.response;

  const modBlocked = await requireModuleEnabled(target.institutionId, 'assignments');
  if (modBlocked) return modBlocked;

  const courseId = req.nextUrl.searchParams.get('courseId');
  const db = getDb();

  const [myEnrollments, instCourses, allAssignments, allRubrics, allCriteria] = await Promise.all([
    db.select({ courseId: enrollments.courseId }).from(enrollments).where(eq(enrollments.userId, auth.session.userId)),
    db
      .select({ id: courses.id, title: courses.title, code: courses.code, createdBy: courses.createdBy })
      .from(courses)
      .where(and(eq(courses.institutionId, target.institutionId), isNull(courses.deletedAt))),
    db
      .select()
      .from(assignments)
      .where(
        courseId
          ? and(eq(assignments.institutionId, target.institutionId), eq(assignments.courseId, courseId), isNull(assignments.deletedAt))
          : and(eq(assignments.institutionId, target.institutionId), isNull(assignments.deletedAt)),
      )
      .orderBy(desc(assignments.createdAt)),
    db.select().from(rubrics).where(eq(rubrics.institutionId, target.institutionId)),
    db.select().from(rubricCriteria),
  ]);

  const courseMap = new Map(instCourses.map((c) => [c.id, c]));
  const enrolledSet = new Set(myEnrollments.map((e) => e.courseId));
  const portal = req.nextUrl.searchParams.get('portal');
  const canGradeAny = await requirePermission(req, 'assignments.grade', { institutionId: target.institutionId });
  const isStaff = portal !== 'learn' && canGradeAny.ok;

  const visible = isStaff
    ? allAssignments
    : allAssignments.filter((a) => a.isPublished && enrolledSet.has(a.courseId));

  const rubricMap = new Map(allRubrics.map((r) => [r.id, r]));
  const criteriaByRubric = new Map<string, typeof allCriteria>();
  for (const cr of allCriteria) {
    const arr = criteriaByRubric.get(cr.rubricId) ?? [];
    arr.push(cr);
    criteriaByRubric.set(cr.rubricId, arr);
  }

  return NextResponse.json({
    assignments: visible.map((a) => ({
      ...a,
      course: courseMap.get(a.courseId) ?? null,
      rubric: a.rubricId
        ? {
            ...(rubricMap.get(a.rubricId) ?? {}),
            criteria: criteriaByRubric.get(a.rubricId) ?? [],
          }
        : null,
    })),
  });
}

const createAssignmentSchema = z.object({
  courseId: z.string().uuid(),
  title: z.string().min(2).max(160),
  instructions: z.string().max(15000).default(''),
  dueAt: z.string().datetime().nullable().optional(),
  allowLate: z.boolean().default(true),
  latePenaltyPercentPerDay: z.number().min(0).max(100).default(0),
  maxMarks: z.number().positive().max(10000).default(100),
  allowResubmission: z.boolean().default(true),
  isGroupWork: z.boolean().default(false),
  submissionTypes: z.array(z.enum(['file', 'text', 'link', 'media'])).default(['file', 'text', 'link']),
  rubric: z
    .object({
      title: z.string().min(1),
      criteria: z.array(
        z.object({
          title: z.string().min(1),
          description: z.string().optional(),
          maxPoints: z.number().positive(),
        }),
      ),
    })
    .optional(),
});

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const parsed = createAssignmentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid assignment payload', details: parsed.error.flatten() }, { status: 400 });
  }

  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;

  const check = await canManageCourse(auth.session, parsed.data.courseId);
  if (!check.allowed || !check.course) {
    return NextResponse.json({ error: 'Not authorized to create assignments in this course' }, { status: 403 });
  }

  const modBlocked = await requireModuleEnabled(check.course.institutionId, 'assignments');
  if (modBlocked) return modBlocked;

  const db = getDb();
  let rubricId: string | null = null;
  if (parsed.data.rubric && parsed.data.rubric.criteria.length > 0) {
    const [rub] = await db
      .insert(rubrics)
      .values({
        institutionId: check.course.institutionId,
        courseId: check.course.id,
        title: parsed.data.rubric.title.trim(),
      })
      .returning();
    rubricId = rub!.id;
    for (let i = 0; i < parsed.data.rubric.criteria.length; i++) {
      const cr = parsed.data.rubric.criteria[i]!;
      await db.insert(rubricCriteria).values({
        rubricId,
        title: cr.title.trim(),
        description: cr.description ?? null,
        maxPoints: String(cr.maxPoints),
        sortOrder: i + 1,
      });
    }
  }

  const [created] = await db
    .insert(assignments)
    .values({
      institutionId: check.course.institutionId,
      courseId: check.course.id,
      title: parsed.data.title.trim(),
      instructions: parsed.data.instructions,
      dueAt: parsed.data.dueAt ? new Date(parsed.data.dueAt) : null,
      allowLate: parsed.data.allowLate,
      latePenaltyPercentPerDay: String(parsed.data.latePenaltyPercentPerDay),
      maxMarks: String(parsed.data.maxMarks),
      allowResubmission: parsed.data.allowResubmission,
      isGroupWork: parsed.data.isGroupWork,
      submissionTypes: parsed.data.submissionTypes,
      rubricId,
    })
    .returning();

  // Create linked Gradebook item
  await db.insert(gradeItems).values({
    institutionId: check.course.institutionId,
    courseId: check.course.id,
    sourceType: 'assignment',
    sourceId: created!.id,
    title: created!.title,
    maxPoints: String(parsed.data.maxMarks),
  });

  return NextResponse.json({ assignment: created }, { status: 201 });
}
