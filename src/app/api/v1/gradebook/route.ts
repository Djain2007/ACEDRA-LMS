import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { and, eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import {
  courses,
  enrollments,
  gradeCategories,
  gradeHistory,
  gradeItems,
  grades,
  gradingScales,
  users,
} from '@/server/db/schema';
import { requireAuth, requirePermission } from '@/server/auth/rbac';
import { canManageCourse } from '@/server/courses/access';
import { computeWeightedCourseGrade } from '@/server/assessments/grading';
import { requireModuleEnabled } from '@/server/modules/registry';
import { escapeCsvCell } from '@/server/security/sanitize';

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;

  const modBlocked = await requireModuleEnabled(auth.session.institutionId, 'gradebook');
  if (modBlocked) return modBlocked;

  const courseId = req.nextUrl.searchParams.get('courseId');
  const format = req.nextUrl.searchParams.get('format');
  const db = getDb();

  if (!courseId) {
    // Student personal grade summary across all enrolled courses
    const myEnrollments = await db
      .select({
        courseId: enrollments.courseId,
        courseTitle: courses.title,
        courseCode: courses.code,
      })
      .from(enrollments)
      .innerJoin(courses, eq(enrollments.courseId, courses.id))
      .where(eq(enrollments.userId, auth.session.userId));

    const results = [];
    for (const enr of myEnrollments) {
      const [cats, items, userGrades] = await Promise.all([
        db.select().from(gradeCategories).where(eq(gradeCategories.courseId, enr.courseId)),
        db.select().from(gradeItems).where(eq(gradeItems.courseId, enr.courseId)),
        db.select().from(grades).where(and(eq(grades.courseId, enr.courseId), eq(grades.userId, auth.session.userId))),
      ]);
      const summary = computeWeightedCourseGrade(cats, items, userGrades);
      results.push({
        courseId: enr.courseId,
        courseCode: enr.courseCode,
        courseTitle: enr.courseTitle,
        ...summary,
        items: items.map((it) => {
          const g = userGrades.find((ug) => ug.gradeItemId === it.id);
          return {
            id: it.id,
            title: it.title,
            maxPoints: Number(it.maxPoints),
            score: g ? Number(g.score) : null,
            feedback: g?.feedback ?? null,
          };
        }),
      });
    }
    return NextResponse.json({ courses: results });
  }

  // Course-level gradebook (requires grades.view or course management)
  const [course] = await db.select().from(courses).where(eq(courses.id, courseId)).limit(1);
  if (!course || course.deletedAt) {
    return NextResponse.json({ error: 'Course not found' }, { status: 404 });
  }
  if (!auth.session.isPlatformUser && auth.session.institutionId !== course.institutionId) {
    return NextResponse.json({ error: 'Cross-institution access denied' }, { status: 403 });
  }

  const check = await canManageCourse(auth.session, courseId);
  const perm = await requirePermission(req, 'grades.view', {
    institutionId: course.institutionId,
    courseId,
  });

  if (!check.allowed && !perm.ok) {
    return NextResponse.json({ error: 'Not authorized to view course gradebook' }, { status: 403 });
  }

  const [cats, items, allGrades, participants, scales] = await Promise.all([
    db.select().from(gradeCategories).where(eq(gradeCategories.courseId, courseId)),
    db.select().from(gradeItems).where(eq(gradeItems.courseId, courseId)),
    db.select().from(grades).where(eq(grades.courseId, courseId)),
    db
      .select({ userId: users.id, displayName: users.displayName, email: users.email })
      .from(enrollments)
      .innerJoin(users, eq(enrollments.userId, users.id))
      .where(and(eq(enrollments.courseId, courseId), eq(enrollments.institutionId, course.institutionId))),
    db.select().from(gradingScales).where(eq(gradingScales.institutionId, course.institutionId)),
  ]);

  const rows = participants.map((p) => {
    const uGrades = allGrades.filter((g) => g.userId === p.userId);
    const summary = computeWeightedCourseGrade(cats, items, uGrades);
    return {
      userId: p.userId,
      displayName: p.displayName,
      email: p.email,
      ...summary,
      scores: Object.fromEntries(uGrades.map((g) => [g.gradeItemId, Number(g.score)])),
    };
  });

  if (format === 'csv') {
    const header = [
      escapeCsvCell('Learner Name'),
      escapeCsvCell('Email'),
      ...items.map((i) => escapeCsvCell(i.title)),
      escapeCsvCell('Total %'),
      escapeCsvCell('Letter'),
    ].join(',');
    const lines = rows.map((r) =>
      [
        escapeCsvCell(r.displayName),
        escapeCsvCell(r.email),
        ...items.map((i) => escapeCsvCell(r.scores[i.id] ?? '')),
        escapeCsvCell(r.percentage),
        escapeCsvCell(r.letter),
      ].join(','),
    );
    return new NextResponse([header, ...lines].join('\n'), {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="gradebook-${courseId.slice(0, 8)}.csv"`,
      },
    });
  }

  return NextResponse.json({ categories: cats, items, rows, scales });
}

const mutateGradebookSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('upsert_score'),
    courseId: z.string().uuid(),
    gradeItemId: z.string().uuid(),
    userId: z.string().uuid(),
    score: z.number().min(0),
    feedback: z.string().max(2000).optional(),
    reason: z.string().max(300).optional(),
  }),
  z.object({
    action: z.literal('create_category'),
    courseId: z.string().uuid(),
    name: z.string().min(1).max(80),
    weightPercent: z.number().min(0).max(100),
  }),
  z.object({
    action: z.literal('create_item'),
    courseId: z.string().uuid(),
    categoryId: z.string().uuid().nullable().optional(),
    title: z.string().min(1).max(120),
    maxPoints: z.number().positive(),
  }),
]);

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const parsed = mutateGradebookSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: 'Invalid gradebook action' }, { status: 400 });

  const db = getDb();
  const [course] = await db.select().from(courses).where(eq(courses.id, parsed.data.courseId)).limit(1);
  if (!course || course.deletedAt) {
    return NextResponse.json({ error: 'Course not found' }, { status: 404 });
  }

  const auth = await requirePermission(req, 'grades.edit', {
    institutionId: course.institutionId,
    courseId: course.id,
  });
  if (!auth.ok) return auth.response;

  const modBlocked = await requireModuleEnabled(course.institutionId, 'gradebook');
  if (modBlocked) return modBlocked;

  if (parsed.data.action === 'create_category') {
    const [cat] = await db
      .insert(gradeCategories)
      .values({
        institutionId: course.institutionId,
        courseId: course.id,
        name: parsed.data.name.trim(),
        weightPercent: String(parsed.data.weightPercent),
      })
      .returning();
    return NextResponse.json({ category: cat }, { status: 201 });
  }

  if (parsed.data.action === 'create_item') {
    if (parsed.data.categoryId) {
      const [cat] = await db
        .select({ id: gradeCategories.id })
        .from(gradeCategories)
        .where(
          and(
            eq(gradeCategories.id, parsed.data.categoryId),
            eq(gradeCategories.courseId, course.id),
            eq(gradeCategories.institutionId, course.institutionId),
          ),
        )
        .limit(1);
      if (!cat) {
        return NextResponse.json({ error: 'Grade category does not belong to this course' }, { status: 400 });
      }
    }
    const [item] = await db
      .insert(gradeItems)
      .values({
        institutionId: course.institutionId,
        courseId: course.id,
        categoryId: parsed.data.categoryId ?? null,
        sourceType: 'manual',
        title: parsed.data.title.trim(),
        maxPoints: String(parsed.data.maxPoints),
      })
      .returning();
    return NextResponse.json({ item }, { status: 201 });
  }

  const [itemRow] = await db
    .select({ id: gradeItems.id })
    .from(gradeItems)
    .where(
      and(
        eq(gradeItems.id, parsed.data.gradeItemId),
        eq(gradeItems.courseId, course.id),
        eq(gradeItems.institutionId, course.institutionId),
      ),
    )
    .limit(1);
  if (!itemRow) {
    return NextResponse.json({ error: 'Grade item does not belong to this course' }, { status: 404 });
  }

  const [learnerRow] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.id, parsed.data.userId), eq(users.institutionId, course.institutionId)))
    .limit(1);
  if (!learnerRow) {
    return NextResponse.json({ error: 'Learner does not belong to this institution' }, { status: 404 });
  }

  const [existing] = await db
    .select()
    .from(grades)
    .where(and(eq(grades.gradeItemId, parsed.data.gradeItemId), eq(grades.userId, parsed.data.userId)))
    .limit(1);

  if (existing) {
    await db
      .update(grades)
      .set({
        score: String(parsed.data.score),
        feedback: parsed.data.feedback ?? existing.feedback,
        isManualOverride: true,
        gradedBy: auth.session.userId,
        updatedAt: new Date(),
      })
      .where(eq(grades.id, existing.id));
    await db.insert(gradeHistory).values({
      gradeId: existing.id,
      previousScore: existing.score,
      newScore: String(parsed.data.score),
      reason: parsed.data.reason ?? 'Manual gradebook adjustment',
      changedBy: auth.session.userId,
    });
  } else {
    const [created] = await db
      .insert(grades)
      .values({
        institutionId: course.institutionId,
        courseId: course.id,
        gradeItemId: parsed.data.gradeItemId,
        userId: parsed.data.userId,
        score: String(parsed.data.score),
        feedback: parsed.data.feedback ?? null,
        isManualOverride: true,
        gradedBy: auth.session.userId,
      })
      .returning();
    await db.insert(gradeHistory).values({
      gradeId: created!.id,
      previousScore: null,
      newScore: String(parsed.data.score),
      reason: parsed.data.reason ?? 'Manual grade entry',
      changedBy: auth.session.userId,
    });
  }

  return NextResponse.json({ ok: true });
}
