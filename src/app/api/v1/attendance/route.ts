import crypto from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { and, desc, eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import {
  attendanceRecords,
  attendanceSessions,
  classSchedules,
  courses,
  enrollments,
  institutionPlugins,
  notifications,
  users,
} from '@/server/db/schema';
import { requireAuth, requirePermission, resolveTargetInstitutionId } from '@/server/auth/rbac';
import { getSettingValue } from '@/server/config/settings';
import { recordLearningEvent } from '@/server/audit/logger';
import { requireModuleEnabled } from '@/server/modules/registry';

async function isQrPluginEnabled(institutionId: string): Promise<boolean> {
  const db = getDb();
  const [row] = await db
    .select({ enabled: institutionPlugins.enabled })
    .from(institutionPlugins)
    .where(and(eq(institutionPlugins.institutionId, institutionId), eq(institutionPlugins.pluginId, 'qr-attendance')))
    .limit(1);
  return row ? row.enabled : true;
}

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;

  const target = resolveTargetInstitutionId(auth.session);
  if (!target.ok) return target.response;

  const modBlocked = await requireModuleEnabled(target.institutionId, 'attendance');
  if (modBlocked) return modBlocked;

  const db = getDb();
  const [staffCheck, manageCheck] = await Promise.all([
    requirePermission(req, 'attendance.view', { institutionId: target.institutionId }),
    requirePermission(req, 'attendance.manage', { institutionId: target.institutionId }),
  ]);

  const [schedules, sessions, records, instCourses, qrEnabled, threshold] = await Promise.all([
    db.select().from(classSchedules).where(eq(classSchedules.institutionId, target.institutionId)),
    db
      .select()
      .from(attendanceSessions)
      .where(eq(attendanceSessions.institutionId, target.institutionId))
      .orderBy(desc(attendanceSessions.sessionDate)),
    staffCheck.ok
      ? db
          .select({
            record: attendanceRecords,
            userName: users.displayName,
            userEmail: users.email,
          })
          .from(attendanceRecords)
          .innerJoin(users, eq(attendanceRecords.userId, users.id))
          .where(eq(attendanceRecords.institutionId, target.institutionId))
      : db
          .select({
            record: attendanceRecords,
            userName: users.displayName,
            userEmail: users.email,
          })
          .from(attendanceRecords)
          .innerJoin(users, eq(attendanceRecords.userId, users.id))
          .where(
            and(
              eq(attendanceRecords.institutionId, target.institutionId),
              eq(attendanceRecords.userId, auth.session.userId),
            ),
          ),
    db.select({ id: courses.id, code: courses.code, title: courses.title }).from(courses).where(eq(courses.institutionId, target.institutionId)),
    isQrPluginEnabled(target.institutionId),
    getSettingValue<number>('attendance.min_threshold_percent', { institutionId: target.institutionId }, 75),
  ]);

  const courseMap = new Map(instCourses.map((c) => [c.id, c]));

  return NextResponse.json({
    qrModuleEnabled: qrEnabled,
    thresholdPercent: Number(threshold) || 75,
    schedules: schedules.map((s) => ({ ...s, course: courseMap.get(s.courseId) ?? null })),
    sessions: sessions.map((s) => ({
      ...s,
      qrToken: manageCheck.ok ? s.qrToken : null,
      course: courseMap.get(s.courseId) ?? null,
      records: records
        .filter((r) => r.record.sessionId === s.id)
        .map((r) => ({ ...r.record, userName: r.userName, userEmail: r.userEmail })),
    })),
    myRecords: records
      .filter((r) => r.record.userId === auth.session.userId)
      .map((r) => ({ ...r.record })),
  });
}

const postAttendanceSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('create_schedule'),
    courseId: z.string().uuid(),
    title: z.string().min(2).max(120),
    deliveryType: z.enum(['online', 'offline', 'hybrid']).default('online'),
    locationOrUrl: z.string().max(300).optional(),
    dayOfWeek: z.number().int().min(0).max(6).default(1),
    startTime: z.string().min(4).max(10),
    endTime: z.string().min(4).max(10),
  }),
  z.object({
    action: z.literal('create_session'),
    courseId: z.string().uuid(),
    title: z.string().min(2).max(120),
    sessionDate: z.string().optional(),
    enableQr: z.boolean().default(false),
  }),
  z.object({
    action: z.literal('mark'),
    sessionId: z.string().uuid(),
    userId: z.string().uuid(),
    status: z.enum(['present', 'absent', 'late', 'excused']),
    notes: z.string().max(400).optional(),
  }),
  z.object({
    action: z.literal('qr_checkin'),
    qrToken: z.string().min(6),
  }),
]);

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const parsed = postAttendanceSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: 'Invalid attendance payload' }, { status: 400 });

  const modBlocked = await requireModuleEnabled((await requireAuth(req).then((r) => (r.ok ? r.session.institutionId : null))), 'attendance');
  if (modBlocked) return modBlocked;

  const db = getDb();

  if (parsed.data.action === 'qr_checkin') {
    const auth = await requireAuth(req);
    if (!auth.ok) return auth.response;

    const instId = auth.session.institutionId;
    if (!instId || !(await isQrPluginEnabled(instId))) {
      return NextResponse.json({ error: 'QR Attendance module is disabled for this institution' }, { status: 400 });
    }

    const [sess] = await db
      .select()
      .from(attendanceSessions)
      .where(and(eq(attendanceSessions.institutionId, instId), eq(attendanceSessions.qrToken, parsed.data.qrToken)))
      .limit(1);

    if (!sess || (sess.qrExpiresAt && new Date(sess.qrExpiresAt) < new Date())) {
      return NextResponse.json({ error: 'QR token is invalid or expired' }, { status: 400 });
    }

    const [enrolled] = await db
      .select({ id: enrollments.id })
      .from(enrollments)
      .where(and(eq(enrollments.courseId, sess.courseId), eq(enrollments.userId, auth.session.userId)))
      .limit(1);
    if (!enrolled) return NextResponse.json({ error: 'Not enrolled in this course' }, { status: 403 });

    const existing = await db
      .select({ id: attendanceRecords.id })
      .from(attendanceRecords)
      .where(and(eq(attendanceRecords.sessionId, sess.id), eq(attendanceRecords.userId, auth.session.userId)))
      .limit(1);

    if (!existing[0]) {
      await db.insert(attendanceRecords).values({
        institutionId: instId,
        sessionId: sess.id,
        userId: auth.session.userId,
        status: 'present',
        method: 'qr',
      });
    }

    await recordLearningEvent({
      institutionId: instId,
      userId: auth.session.userId,
      courseId: sess.courseId,
      eventType: 'attendance_marked',
      objectType: 'attendance_session',
      objectId: sess.id,
      payload: { method: 'qr', status: 'present' },
    });

    return NextResponse.json({ ok: true, sessionTitle: sess.title });
  }

  const auth = await requirePermission(req, 'attendance.manage');
  if (!auth.ok) return auth.response;

  const instId = auth.institutionId;
  if (!instId) {
    return NextResponse.json({ error: 'Institution context required' }, { status: 400 });
  }

  if (parsed.data.action === 'create_schedule') {
    const [course] = await db
      .select({ id: courses.id })
      .from(courses)
      .where(and(eq(courses.id, parsed.data.courseId), eq(courses.institutionId, instId)))
      .limit(1);
    if (!course) return NextResponse.json({ error: 'Course not found in this institution' }, { status: 404 });

    const [sched] = await db
      .insert(classSchedules)
      .values({
        institutionId: instId,
        courseId: parsed.data.courseId,
        instructorId: auth.session.userId,
        title: parsed.data.title.trim(),
        deliveryType: parsed.data.deliveryType,
        locationOrUrl: parsed.data.locationOrUrl ?? null,
        dayOfWeek: parsed.data.dayOfWeek,
        startTime: parsed.data.startTime,
        endTime: parsed.data.endTime,
      })
      .returning();
    return NextResponse.json({ schedule: sched }, { status: 201 });
  }

  if (parsed.data.action === 'create_session') {
    const [course] = await db
      .select({ id: courses.id })
      .from(courses)
      .where(and(eq(courses.id, parsed.data.courseId), eq(courses.institutionId, instId)))
      .limit(1);
    if (!course) return NextResponse.json({ error: 'Course not found in this institution' }, { status: 404 });

    const qrAllowed = parsed.data.enableQr && (await isQrPluginEnabled(instId));
    const qrToken = qrAllowed ? crypto.randomBytes(5).toString('hex').toUpperCase() : null;
    const [sess] = await db
      .insert(attendanceSessions)
      .values({
        institutionId: instId,
        courseId: parsed.data.courseId,
        title: parsed.data.title.trim(),
        sessionDate: parsed.data.sessionDate ? new Date(parsed.data.sessionDate) : new Date(),
        qrToken,
        qrExpiresAt: qrAllowed ? new Date(Date.now() + 2 * 3600 * 1000) : null,
        createdBy: auth.session.userId,
      })
      .returning();
    return NextResponse.json({ session: sess }, { status: 201 });
  }

  // Mark individual learner attendance
  const [sess] = await db
    .select()
    .from(attendanceSessions)
    .where(and(eq(attendanceSessions.id, parsed.data.sessionId), eq(attendanceSessions.institutionId, instId)))
    .limit(1);
  if (!sess) return NextResponse.json({ error: 'Attendance session not found' }, { status: 404 });

  const [learner] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.id, parsed.data.userId), eq(users.institutionId, instId)))
    .limit(1);
  if (!learner) return NextResponse.json({ error: 'User not found in this institution' }, { status: 404 });

  const existing = await db
    .select({ id: attendanceRecords.id })
    .from(attendanceRecords)
    .where(and(eq(attendanceRecords.sessionId, sess.id), eq(attendanceRecords.userId, parsed.data.userId)))
    .limit(1);

  if (existing[0]) {
    await db
      .update(attendanceRecords)
      .set({
        status: parsed.data.status,
        notes: parsed.data.notes ?? null,
        markedBy: auth.session.userId,
        markedAt: new Date(),
      })
      .where(eq(attendanceRecords.id, existing[0].id));
  } else {
    await db.insert(attendanceRecords).values({
      institutionId: instId,
      sessionId: sess.id,
      userId: parsed.data.userId,
      status: parsed.data.status,
      method: 'manual',
      notes: parsed.data.notes ?? null,
      markedBy: auth.session.userId,
    });
  }

  if (parsed.data.status === 'absent') {
    await db.insert(notifications).values({
      institutionId: instId,
      userId: parsed.data.userId,
      category: 'attendance',
      title: 'Absence Recorded',
      body: `You were marked absent for "${sess.title}".`,
      linkUrl: '/learn/attendance',
    });
  }

  return NextResponse.json({ ok: true });
}
