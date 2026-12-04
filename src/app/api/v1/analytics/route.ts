import { NextResponse, type NextRequest } from 'next/server';
import { and, eq, gte, isNull } from 'drizzle-orm';
import { getDb } from '@/server/db';
import {
  assignmentSubmissions,
  attendanceRecords,
  courses,
  enrollments,
  grades,
  learningEvents,
  quizAttempts,
  users,
} from '@/server/db/schema';
import { requireAuth, requirePermission, resolveTargetInstitutionId } from '@/server/auth/rbac';
import { requireModuleEnabled } from '@/server/modules/registry';

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;

  const target = resolveTargetInstitutionId(auth.session);
  if (!target.ok) return target.response;

  const modBlocked = await requireModuleEnabled(target.institutionId, 'analytics');
  if (modBlocked) return modBlocked;

  const courseId = req.nextUrl.searchParams.get('courseId');
  const orgUnitId = req.nextUrl.searchParams.get('orgUnitId');
  const days = Number(req.nextUrl.searchParams.get('days') ?? '30') || 30;
  const since = new Date(Date.now() - days * 86400_000);

  const db = getDb();
  const instPerm = await requirePermission(req, 'analytics.view_institution', { institutionId: target.institutionId });
  const coursePerm = await requirePermission(req, 'analytics.view_course', { institutionId: target.institutionId });

  if (!instPerm.ok && !coursePerm.ok) {
    // Student analytics (strictly own records)
    const [myEnr, myEvents, myGrades, myAtt] = await Promise.all([
      db.select().from(enrollments).where(eq(enrollments.userId, auth.session.userId)),
      db.select().from(learningEvents).where(and(eq(learningEvents.userId, auth.session.userId), gte(learningEvents.occurredAt, since))),
      db.select().from(grades).where(eq(grades.userId, auth.session.userId)),
      db.select().from(attendanceRecords).where(eq(attendanceRecords.userId, auth.session.userId)),
    ]);

    return NextResponse.json({
      scope: 'student',
      enrolledCourses: myEnr.length,
      completedCourses: myEnr.filter((e) => e.progressPercent >= 100).length,
      avgProgress: myEnr.length > 0 ? Math.round(myEnr.reduce((a, b) => a + b.progressPercent, 0) / myEnr.length) : 0,
      eventsCount: myEvents.length,
      gradesCount: myGrades.length,
      attendanceCount: myAtt.length,
    });
  }

  const [allCourses, allUsers, allEnrollments, allSubmissions, allAttempts, allAttendance, events] = await Promise.all([
    db.select().from(courses).where(and(eq(courses.institutionId, target.institutionId), isNull(courses.deletedAt))),
    db.select({ id: users.id, displayName: users.displayName, email: users.email, status: users.status }).from(users).where(and(eq(users.institutionId, target.institutionId), isNull(users.deletedAt))),
    db.select().from(enrollments).where(eq(enrollments.institutionId, target.institutionId)),
    db.select().from(assignmentSubmissions).where(eq(assignmentSubmissions.institutionId, target.institutionId)),
    db.select().from(quizAttempts).where(eq(quizAttempts.institutionId, target.institutionId)),
    db.select().from(attendanceRecords).where(eq(attendanceRecords.institutionId, target.institutionId)),
    db.select().from(learningEvents).where(and(eq(learningEvents.institutionId, target.institutionId), gte(learningEvents.occurredAt, since))),
  ]);

  const filteredCourses = allCourses.filter(
    (c) => (!courseId || c.id === courseId) && (!orgUnitId || c.orgUnitId === orgUnitId),
  );
  const courseIdSet = new Set(filteredCourses.map((c) => c.id));
  const filteredEnrollments = allEnrollments.filter((e) => courseIdSet.has(e.courseId));
  const filteredEvents = events.filter((ev) => !ev.courseId || courseIdSet.has(ev.courseId));

  const activeUserIds = new Set(filteredEvents.map((e) => e.userId));
  const completedCount = filteredEnrollments.filter((e) => e.progressPercent >= 100).length;
  const completionRate =
    filteredEnrollments.length > 0 ? Math.round((completedCount / filteredEnrollments.length) * 100) : 0;

  const presentAtt = allAttendance.filter((a) => a.status === 'present' || a.status === 'late').length;
  const attendanceRate = allAttendance.length > 0 ? Math.round((presentAtt / allAttendance.length) * 100) : 0;

  const passedAttempts = allAttempts.filter((a) => a.passed).length;
  const quizPassRate = allAttempts.length > 0 ? Math.round((passedAttempts / allAttempts.length) * 100) : 0;

  // Compute at-risk learners (progress < 30% in active courses)
  const userMap = new Map(allUsers.map((u) => [u.id, u]));
  const courseMap = new Map(allCourses.map((c) => [c.id, c]));
  const atRiskLearners = filteredEnrollments
    .filter((e) => e.status === 'active' && e.progressPercent < 30)
    .slice(0, 15)
    .map((e) => ({
      userId: e.userId,
      displayName: userMap.get(e.userId)?.displayName ?? 'Learner',
      email: userMap.get(e.userId)?.email ?? '',
      courseTitle: courseMap.get(e.courseId)?.title ?? 'Course',
      progressPercent: e.progressPercent,
    }));

  // Course breakdown chart data
  const coursePerformance = filteredCourses.map((c) => {
    const cEnr = filteredEnrollments.filter((e) => e.courseId === c.id);
    const avgProg = cEnr.length > 0 ? Math.round(cEnr.reduce((a, b) => a + b.progressPercent, 0) / cEnr.length) : 0;
    return {
      label: c.code,
      value: avgProg,
      secondaryValue: cEnr.length,
    };
  });

  // Event activity by type
  const eventCounts = new Map<string, number>();
  for (const ev of filteredEvents) {
    eventCounts.set(ev.eventType, (eventCounts.get(ev.eventType) ?? 0) + 1);
  }

  return NextResponse.json({
    scope: instPerm.ok ? 'institution' : 'course',
    summary: {
      totalUsers: allUsers.length,
      activeUsersInWindow: activeUserIds.size,
      totalCourses: filteredCourses.length,
      totalEnrollments: filteredEnrollments.length,
      completionRate,
      attendanceRate,
      quizPassRate,
      submissionsCount: allSubmissions.length,
      eventsCount: filteredEvents.length,
    },
    coursePerformance,
    activityByType: Array.from(eventCounts.entries()).map(([label, value]) => ({
      label: label.replace(/_/g, ' '),
      value,
    })),
    atRiskLearners,
  });
}
