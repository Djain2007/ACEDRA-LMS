import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { and, eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { courses, enrollments, users } from '@/server/db/schema';
import { requireAuth, requirePermission } from '@/server/auth/rbac';
import { canManageCourse } from '@/server/courses/access';
import { recordAuditLog } from '@/server/audit/logger';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ courseId: string }> },
) {
  const { courseId } = await context.params;
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;

  const db = getDb();
  const [course] = await db.select().from(courses).where(eq(courses.id, courseId)).limit(1);
  if (!course || course.deletedAt) {
    return NextResponse.json({ error: 'Course not found' }, { status: 404 });
  }
  if (!auth.session.isPlatformUser && auth.session.institutionId !== course.institutionId) {
    return NextResponse.json({ error: 'Cross-institution access denied' }, { status: 403 });
  }

  const check = await canManageCourse(auth.session, courseId);
  const perm = await requirePermission(req, 'enrollments.view', {
    institutionId: course.institutionId,
    courseId,
  });
  if (!check.allowed && !perm.ok) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const rows = await db
    .select({
      id: enrollments.id,
      userId: enrollments.userId,
      displayName: users.displayName,
      email: users.email,
      status: enrollments.status,
      progressPercent: enrollments.progressPercent,
      enrolledAt: enrollments.enrolledAt,
      completedAt: enrollments.completedAt,
    })
    .from(enrollments)
    .innerJoin(users, eq(enrollments.userId, users.id))
    .where(and(eq(enrollments.courseId, courseId), eq(enrollments.institutionId, course.institutionId)));

  return NextResponse.json({ participants: rows });
}

const enrollSchema = z.object({
  userId: z.string().uuid().optional(),
  enrollmentCode: z.string().optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ courseId: string }> },
) {
  const { courseId } = await context.params;
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;

  const db = getDb();
  const [course] = await db.select().from(courses).where(eq(courses.id, courseId)).limit(1);
  if (!course || course.deletedAt) {
    return NextResponse.json({ error: 'Course not found' }, { status: 404 });
  }
  if (!auth.session.isPlatformUser && auth.session.institutionId !== course.institutionId) {
    return NextResponse.json({ error: 'Cross-institution enrollment denied' }, { status: 403 });
  }

  const body = await req.json().catch(() => ({}));
  const parsed = enrollSchema.safeParse(body);
  const targetUserId = parsed.success && parsed.data.userId ? parsed.data.userId : auth.session.userId;

  // Enrolling another user requires enrollments.manage
  if (targetUserId !== auth.session.userId) {
    const managePerm = await requirePermission(req, 'enrollments.manage', {
      institutionId: course.institutionId,
      courseId,
    });
    if (!managePerm.ok) return managePerm.response;

    // Ensure target user belongs to the same institution
    const [targetUser] = await db
      .select({ institutionId: users.institutionId })
      .from(users)
      .where(eq(users.id, targetUserId))
      .limit(1);
    if (!targetUser || targetUser.institutionId !== course.institutionId) {
      return NextResponse.json({ error: 'User not found in this institution' }, { status: 404 });
    }
  } else {
    // Self enrollment rules
    if (course.enrollmentMethod === 'manual') {
      return NextResponse.json({ error: 'This course requires administrator or instructor enrollment' }, { status: 403 });
    }
    if (course.enrollmentMethod === 'code' && course.enrollmentCode !== parsed.data?.enrollmentCode) {
      return NextResponse.json({ error: 'Invalid enrollment code' }, { status: 403 });
    }
  }

  const initialStatus =
    targetUserId === auth.session.userId && course.enrollmentMethod === 'approval' ? 'pending' : 'active';

  const existing = await db
    .select({ id: enrollments.id })
    .from(enrollments)
    .where(and(eq(enrollments.courseId, courseId), eq(enrollments.userId, targetUserId)))
    .limit(1);

  if (existing.length > 0) {
    return NextResponse.json({ enrollment: existing[0], alreadyEnrolled: true });
  }

  const [created] = await db
    .insert(enrollments)
    .values({
      institutionId: course.institutionId,
      courseId,
      userId: targetUserId,
      status: initialStatus,
      progressPercent: 0,
    })
    .returning();

  await recordAuditLog({
    institutionId: course.institutionId,
    actorUserId: auth.session.userId,
    action: 'enrollment.created',
    targetType: 'enrollment',
    targetId: created!.id,
    metadata: { courseId, userId: targetUserId, status: initialStatus },
  });

  return NextResponse.json({ enrollment: created }, { status: 201 });
}

const patchEnrollSchema = z.object({
  enrollmentId: z.string().uuid(),
  status: z.enum(['pending', 'active', 'completed', 'dropped', 'suspended']),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ courseId: string }> },
) {
  const { courseId } = await context.params;
  const db = getDb();
  const [course] = await db.select().from(courses).where(eq(courses.id, courseId)).limit(1);
  if (!course || course.deletedAt) {
    return NextResponse.json({ error: 'Course not found' }, { status: 404 });
  }

  const auth = await requirePermission(req, 'enrollments.manage', {
    institutionId: course.institutionId,
    courseId,
  });
  if (!auth.ok) return auth.response;

  const body = await req.json().catch(() => null);
  const parsed = patchEnrollSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: 'Invalid enrollment update' }, { status: 400 });

  await db
    .update(enrollments)
    .set({ status: parsed.data.status, updatedAt: new Date() })
    .where(
      and(
        eq(enrollments.id, parsed.data.enrollmentId),
        eq(enrollments.courseId, courseId),
        eq(enrollments.institutionId, course.institutionId),
      ),
    );

  return NextResponse.json({ ok: true });
}
