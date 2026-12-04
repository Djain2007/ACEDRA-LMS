import { and, eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { courseInstructors, courses, enrollments } from '@/server/db/schema';
import { hasPermission } from '@/server/auth/rbac';
import type { SessionContext } from '@/server/auth/session';

/**
 * Verifies whether the user can edit/manage a specific course:
 * - Must belong to the course's institution (unless platform user)
 * - Either holds institutional `courses.edit` permission or is assigned in `course_instructors` with course-scope permission
 */
export async function canManageCourse(session: SessionContext, courseId: string): Promise<{
  allowed: boolean;
  course?: typeof courses.$inferSelect;
}> {
  const db = getDb();
  const [course] = await db.select().from(courses).where(eq(courses.id, courseId)).limit(1);
  if (!course || course.deletedAt) return { allowed: false };

  if (!session.isPlatformUser && session.institutionId !== course.institutionId) {
    return { allowed: false };
  }

  // Check if user has institution-level courses.edit AND (is assigned instructor OR has admin/designer tier)
  const hasInstEdit = await hasPermission(session, 'courses.edit', {
    institutionId: course.institutionId,
    orgUnitId: course.orgUnitId,
    courseId: course.id,
  });

  if (!hasInstEdit) return { allowed: false, course };

  // If user is an institution admin / owner / academic admin / course designer with courses.create, allow;
  // otherwise require assignment on course_instructors
  const isInstManager = await hasPermission(session, 'courses.delete', {
    institutionId: course.institutionId,
  });
  if (isInstManager || course.createdBy === session.userId) {
    return { allowed: true, course };
  }

  const [assigned] = await db
    .select({ id: courseInstructors.id })
    .from(courseInstructors)
    .where(and(eq(courseInstructors.courseId, courseId), eq(courseInstructors.userId, session.userId)))
    .limit(1);

  if (assigned) return { allowed: true, course };
  return { allowed: false, course };
}

export async function isEnrolledOrStaff(session: SessionContext, courseId: string): Promise<{
  allowed: boolean;
  isStaff: boolean;
  isEnrolled: boolean;
  course?: typeof courses.$inferSelect;
}> {
  const db = getDb();
  const [course] = await db.select().from(courses).where(eq(courses.id, courseId)).limit(1);
  if (!course || course.deletedAt) return { allowed: false, isStaff: false, isEnrolled: false };

  if (!session.isPlatformUser && session.institutionId !== course.institutionId) {
    return { allowed: false, isStaff: false, isEnrolled: false };
  }

  const manageCheck = await canManageCourse(session, courseId);
  if (manageCheck.allowed) {
    return { allowed: true, isStaff: true, isEnrolled: false, course };
  }

  const [graderCheck, enr] = await Promise.all([
    hasPermission(session, 'assignments.grade', { institutionId: course.institutionId, courseId }),
    db
      .select({ id: enrollments.id, status: enrollments.status })
      .from(enrollments)
      .where(and(eq(enrollments.courseId, courseId), eq(enrollments.userId, session.userId)))
      .limit(1),
  ]);

  if (graderCheck) {
    return { allowed: true, isStaff: true, isEnrolled: false, course };
  }

  const isEnrolled = Boolean(enr[0] && (enr[0].status === 'active' || enr[0].status === 'completed'));
  return {
    allowed: isEnrolled || course.visibility === 'public',
    isStaff: false,
    isEnrolled,
    course,
  };
}
