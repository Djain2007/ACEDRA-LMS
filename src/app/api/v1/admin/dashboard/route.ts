import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { getDb } from '@/server/db';
import {
  assignments,
  auditLogs,
  courses,
  dashboardLayouts,
  enrollments,
  learningEvents,
  quizzes,
  roleAssignments,
  roles,
  users,
} from '@/server/db/schema';
import { requirePermission, resolveTargetInstitutionId } from '@/server/auth/rbac';

const DEFAULT_ADMIN_WIDGETS = [
  { id: 'kpis', visible: true, order: 1, size: 'lg' as const },
  { id: 'enrollment_trend', visible: true, order: 2, size: 'md' as const },
  { id: 'recent_events', visible: true, order: 3, size: 'md' as const },
  { id: 'upcoming_assessments', visible: true, order: 4, size: 'md' as const },
  { id: 'system_health', visible: true, order: 5, size: 'md' as const },
];

export async function GET(req: NextRequest) {
  const requestedInst = req.nextUrl.searchParams.get('institutionId');
  const auth = await requirePermission(req, 'settings.view', {
    institutionId: requestedInst ?? undefined,
  });
  if (!auth.ok) return auth.response;

  const target = resolveTargetInstitutionId(auth.session, requestedInst);
  if (!target.ok) return target.response;

  const db = getDb();
  const [
    instUsers,
    instRoles,
    instCourses,
    instEnrollments,
    instAssignments,
    instQuizzes,
    recentAudit,
    recentEvents,
    layoutRows,
  ] = await Promise.all([
    db.select({ id: users.id, status: users.status }).from(users).where(and(eq(users.institutionId, target.institutionId), isNull(users.deletedAt))),
    db
      .select({ userId: roleAssignments.userId, tier: roles.tier })
      .from(roleAssignments)
      .innerJoin(roles, eq(roleAssignments.roleId, roles.id))
      .where(eq(roleAssignments.institutionId, target.institutionId)),
    db.select().from(courses).where(and(eq(courses.institutionId, target.institutionId), isNull(courses.deletedAt))),
    db.select().from(enrollments).where(eq(enrollments.institutionId, target.institutionId)),
    db.select().from(assignments).where(and(eq(assignments.institutionId, target.institutionId), isNull(assignments.deletedAt))),
    db.select().from(quizzes).where(and(eq(quizzes.institutionId, target.institutionId), isNull(quizzes.deletedAt))),
    db
      .select({
        id: auditLogs.id,
        action: auditLogs.action,
        targetType: auditLogs.targetType,
        createdAt: auditLogs.createdAt,
      })
      .from(auditLogs)
      .where(eq(auditLogs.institutionId, target.institutionId))
      .orderBy(desc(auditLogs.createdAt))
      .limit(8),
    db
      .select()
      .from(learningEvents)
      .where(eq(learningEvents.institutionId, target.institutionId))
      .orderBy(desc(learningEvents.occurredAt))
      .limit(200),
    db
      .select()
      .from(dashboardLayouts)
      .where(and(eq(dashboardLayouts.institutionId, target.institutionId), eq(dashboardLayouts.portal, 'admin')))
      .limit(1),
  ]);

  const studentUserIds = new Set(instRoles.filter((r) => r.tier === 'learning').map((r) => r.userId));
  const instructorUserIds = new Set(instRoles.filter((r) => r.tier === 'teaching').map((r) => r.userId));

  const activeCourses = instCourses.filter((c) => c.status === 'published').length;
  const pendingEnrollments = instEnrollments.filter((e) => e.status === 'pending').length;
  const completedEnrollments = instEnrollments.filter((e) => e.status === 'completed' || e.progressPercent >= 100).length;
  const completionRate = instEnrollments.length > 0 ? Math.round((completedEnrollments / instEnrollments.length) * 100) : 0;

  // Build real enrollment trend by month (last 6 months)
  const trendMap = new Map<string, number>();
  for (let i = 5; i >= 0; i--) {
    const d = new Date();
    d.setMonth(d.getMonth() - i);
    const label = d.toLocaleString('en-US', { month: 'short' });
    trendMap.set(label, 0);
  }
  for (const enr of instEnrollments) {
    const label = new Date(enr.enrolledAt).toLocaleString('en-US', { month: 'short' });
    if (trendMap.has(label)) {
      trendMap.set(label, (trendMap.get(label) ?? 0) + 1);
    }
  }

  const now = new Date();
  const upcomingAssessments = [
    ...instAssignments
      .filter((a) => a.dueAt && new Date(a.dueAt) >= now)
      .map((a) => ({ id: a.id, title: a.title, type: 'Assignment', dueAt: a.dueAt })),
    ...instQuizzes
      .filter((q) => q.availableUntil && new Date(q.availableUntil) >= now)
      .map((q) => ({ id: q.id, title: q.title, type: 'Quiz', dueAt: q.availableUntil })),
  ].slice(0, 6);

  return NextResponse.json({
    metrics: {
      totalUsers: instUsers.length,
      totalStudents: studentUserIds.size,
      totalInstructors: instructorUserIds.size,
      activeCourses,
      totalCourses: instCourses.length,
      pendingEnrollments,
      totalEnrollments: instEnrollments.length,
      completionRate,
      recentLearningEventsCount: recentEvents.length,
    },
    enrollmentTrend:
      instEnrollments.length === 0
        ? []
        : Array.from(trendMap.entries()).map(([label, value]) => ({ label, value })),
    upcomingAssessments,
    recentAuditEvents: recentAudit,
    recentActivities: recentEvents.slice(0, 8),
    widgets: layoutRows[0]?.widgetsJson ?? DEFAULT_ADMIN_WIDGETS,
  });
}

const layoutSchema = z.object({
  widgets: z.array(
    z.object({
      id: z.string(),
      visible: z.boolean(),
      order: z.number().int(),
      size: z.enum(['sm', 'md', 'lg']),
    }),
  ),
});

export async function PUT(req: NextRequest) {
  const auth = await requirePermission(req, 'settings.manage');
  if (!auth.ok) return auth.response;

  const target = resolveTargetInstitutionId(auth.session);
  if (!target.ok) return target.response;

  const body = await req.json().catch(() => null);
  const parsed = layoutSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid widget layout' }, { status: 400 });
  }

  const db = getDb();
  const existing = await db
    .select({ id: dashboardLayouts.id })
    .from(dashboardLayouts)
    .where(and(eq(dashboardLayouts.institutionId, target.institutionId), eq(dashboardLayouts.portal, 'admin')))
    .limit(1);

  if (existing[0]) {
    await db
      .update(dashboardLayouts)
      .set({ widgetsJson: parsed.data.widgets, updatedAt: new Date() })
      .where(eq(dashboardLayouts.id, existing[0].id));
  } else {
    await db.insert(dashboardLayouts).values({
      institutionId: target.institutionId,
      portal: 'admin',
      userId: auth.session.userId,
      widgetsJson: parsed.data.widgets,
    });
  }

  return NextResponse.json({ ok: true });
}
