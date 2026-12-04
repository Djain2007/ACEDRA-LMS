import { NextResponse, type NextRequest } from 'next/server';
import { desc, eq, isNull } from 'drizzle-orm';
import { getDb, getDbState } from '@/server/db';
import {
  backgroundJobs,
  courses,
  enrollments,
  institutions,
  users,
} from '@/server/db/schema';
import { requirePermission } from '@/server/auth/rbac';
import { getPersistedInstallationState } from '@/server/auth/tenancy';

export async function GET(req: NextRequest) {
  const auth = await requirePermission(req, 'platform.health.view', { institutionId: null });
  if (!auth.ok) return auth.response;

  const db = getDb();
  const [installState, instRows, userRows, courseRows, enrollRows, jobRows, platformOperators] = await Promise.all([
    getPersistedInstallationState(),
    db.select().from(institutions).where(isNull(institutions.deletedAt)),
    db.select({ id: users.id, institutionId: users.institutionId }).from(users).where(isNull(users.deletedAt)),
    db.select({ id: courses.id, institutionId: courses.institutionId }).from(courses).where(isNull(courses.deletedAt)),
    db.select({ id: enrollments.id, institutionId: enrollments.institutionId }).from(enrollments),
    db.select().from(backgroundJobs).orderBy(desc(backgroundJobs.createdAt)).limit(20),
    db
      .select({
        id: users.id,
        email: users.email,
        displayName: users.displayName,
        status: users.status,
        lastLoginAt: users.lastLoginAt,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(eq(users.isPlatformUser, true)),
  ]);

  const dbState = getDbState();

  const effectiveInsts =
    installState.deploymentMode === 'single' && installState.primaryInstitutionId
      ? instRows.filter((i) => i.id === installState.primaryInstitutionId)
      : instRows;
  const scopedIds = new Set(effectiveInsts.map((i) => i.id));

  const scopedUsers =
    installState.deploymentMode === 'single'
      ? userRows.filter((u) => !u.institutionId || scopedIds.has(u.institutionId))
      : userRows;
  const scopedCourses =
    installState.deploymentMode === 'single'
      ? courseRows.filter((c) => scopedIds.has(c.institutionId))
      : courseRows;
  const scopedEnrollments =
    installState.deploymentMode === 'single'
      ? enrollRows.filter((e) => scopedIds.has(e.institutionId))
      : enrollRows;

  return NextResponse.json({
    mode: installState.deploymentMode,
    isDemoSeeded: installState.isDemoSeeded,
    databaseDriver: dbState.driver,
    extraDemoInstitutionsDetected:
      installState.deploymentMode === 'single' && instRows.length > 1 ? instRows.length - 1 : 0,
    metrics: {
      institutionsCount: effectiveInsts.length,
      activeInstitutionsCount: effectiveInsts.filter((i) => i.status === 'active').length,
      totalUsersCount: scopedUsers.length,
      totalCoursesCount: scopedCourses.length,
      totalEnrollmentsCount: scopedEnrollments.length,
      queuedJobsCount: jobRows.filter((j) => j.status === 'queued').length,
      failedJobsCount: jobRows.filter((j) => j.status === 'failed').length,
    },
    institutions: effectiveInsts,
    platformUsers: platformOperators,
    recentJobs: jobRows,
  });
}
