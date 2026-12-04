import crypto from 'node:crypto';
import { and, eq, isNull } from 'drizzle-orm';
import { getDb } from '@/server/db';
import {
  attendanceRecords,
  attendanceSessions,
  certificateIssuanceRules,
  certificateTemplates,
  courses,
  gradeItems,
  grades,
  issuedCertificates,
  notifications,
  users,
} from '@/server/db/schema';
import { recordLearningEvent } from '@/server/audit/logger';
import { dispatchNotificationEmail } from '@/server/email/dispatcher';
import { isModuleEnabled } from '@/server/modules/registry';

export function generateVerificationCode(): string {
  return `ACD-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

export function generateCertificateNumber(courseCode?: string | null): string {
  const prefix = (courseCode ?? 'CERT').replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 6) || 'CERT';
  const year = new Date().getUTCFullYear();
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `${prefix}-${year}-${suffix}`;
}

export async function issueCertificateRecord(params: {
  institutionId: string;
  courseId: string;
  userId: string;
  templateId?: string | null;
  programName?: string | null;
  expiryDays?: number | null;
  reissuedFromId?: string | null;
  sendEmail?: boolean;
}) {
  const db = getDb();
  const [[course], [recipient]] = await Promise.all([
    db
      .select()
      .from(courses)
      .where(and(eq(courses.id, params.courseId), eq(courses.institutionId, params.institutionId)))
      .limit(1),
    db
      .select()
      .from(users)
      .where(and(eq(users.id, params.userId), eq(users.institutionId, params.institutionId)))
      .limit(1),
  ]);

  if (!course || !recipient) {
    throw new Error('Course or recipient not found in institution');
  }

  const [existing] = await db
    .select()
    .from(issuedCertificates)
    .where(and(eq(issuedCertificates.courseId, course.id), eq(issuedCertificates.userId, recipient.id)))
    .limit(1);

  let templateId = params.templateId ?? null;
  if (!templateId) {
    const [defaultTpl] = await db
      .select({ id: certificateTemplates.id })
      .from(certificateTemplates)
      .where(
        and(
          eq(certificateTemplates.institutionId, params.institutionId),
          eq(certificateTemplates.isArchived, false),
        ),
      )
      .limit(1);
    templateId = defaultTpl?.id ?? null;
  }

  const code = generateVerificationCode();
  const certNumber = generateCertificateNumber(course.code);
  const now = new Date();
  const expiresAt = params.expiryDays ? new Date(now.getTime() + params.expiryDays * 86400_000) : null;

  let cert;
  if (existing) {
    // Reissue / replace existing active or revoked record cleanly respecting unique (courseId, userId) constraint
    const [updated] = await db
      .update(issuedCertificates)
      .set({
        templateId,
        verificationCode: code,
        certificateNumber: certNumber,
        recipientName: recipient.displayName,
        courseTitle: course.title,
        programName: params.programName ?? existing.programName,
        completionDate: now,
        expiresAt,
        reissuedFromId: params.reissuedFromId ?? existing.id,
        status: 'active',
        revokedReason: null,
        revokedAt: null,
        issuedAt: now,
      })
      .where(eq(issuedCertificates.id, existing.id))
      .returning();
    cert = updated!;
  } else {
    const [created] = await db
      .insert(issuedCertificates)
      .values({
        institutionId: params.institutionId,
        templateId,
        courseId: course.id,
        userId: recipient.id,
        verificationCode: code,
        certificateNumber: certNumber,
        recipientName: recipient.displayName,
        courseTitle: course.title,
        programName: params.programName ?? null,
        completionDate: now,
        expiresAt,
        reissuedFromId: params.reissuedFromId ?? null,
        status: 'active',
      })
      .returning();
    cert = created!;
  }

  await db.insert(notifications).values({
    institutionId: params.institutionId,
    userId: recipient.id,
    category: 'certificate',
    title: existing ? 'Certificate Reissued' : 'Certificate Issued',
    body: `Your certificate for "${course.title}" (${cert.verificationCode}) is ready.`,
    linkUrl: '/learn/certificates',
  });

  await recordLearningEvent({
    institutionId: params.institutionId,
    userId: recipient.id,
    courseId: course.id,
    eventType: 'certificate_issued',
    objectType: 'certificate',
    objectId: cert.verificationCode,
    payload: { reissued: Boolean(existing) },
  });

  if (params.sendEmail !== false) {
    await dispatchNotificationEmail({
      institutionId: params.institutionId,
      eventKey: existing ? 'certificate.reissued' : 'certificate.issued',
      recipientEmail: recipient.email,
      courseId: course.id,
      idempotencyKey: `cert:${cert.verificationCode}`,
      variables: {
        recipientName: recipient.displayName,
        courseTitle: course.title,
        verificationCode: cert.verificationCode,
        certificateUrl: `/verify/${cert.verificationCode}`,
        actionUrl: `/learn/certificates`,
      },
    }).catch(() => undefined);
  }

  return cert;
}

export async function evaluateCertificateRulesForEnrollment(params: {
  institutionId: string;
  courseId: string;
  userId: string;
  courseCertificateEligible: boolean;
}): Promise<string | null> {
  if (!(await isModuleEnabled(params.institutionId, 'certificates'))) {
    return null;
  }

  const db = getDb();
  const [already] = await db
    .select({ id: issuedCertificates.id, verificationCode: issuedCertificates.verificationCode })
    .from(issuedCertificates)
    .where(and(eq(issuedCertificates.courseId, params.courseId), eq(issuedCertificates.userId, params.userId)))
    .limit(1);

  if (already) return already.verificationCode;

  // Check course-specific rule first, then institution-wide fallback rule
  const [courseRule] = await db
    .select()
    .from(certificateIssuanceRules)
    .where(
      and(
        eq(certificateIssuanceRules.institutionId, params.institutionId),
        eq(certificateIssuanceRules.courseId, params.courseId),
      ),
    )
    .limit(1);

  const [globalRule] = courseRule
    ? [undefined]
    : await db
        .select()
        .from(certificateIssuanceRules)
        .where(
          and(
            eq(certificateIssuanceRules.institutionId, params.institutionId),
            isNull(certificateIssuanceRules.courseId),
          ),
        )
        .limit(1);

  const rule = courseRule ?? globalRule;

  if (rule) {
    if (!rule.autoIssue || rule.requireAdminApproval) {
      return null;
    }

    if (rule.minGradePercent > 0) {
      const [items, userGrades] = await Promise.all([
        db.select().from(gradeItems).where(eq(gradeItems.courseId, params.courseId)),
        db
          .select()
          .from(grades)
          .where(and(eq(grades.courseId, params.courseId), eq(grades.userId, params.userId))),
      ]);
      const itemMap = new Map(items.map((i) => [i.id, Number(i.maxPoints) || 100]));
      let earned = 0;
      let maxTotal = 0;
      for (const g of userGrades) {
        if (g.score !== null) {
          earned += Number(g.score);
          maxTotal += itemMap.get(g.gradeItemId) ?? 100;
        }
      }
      const avgPct = maxTotal > 0 ? Math.round((earned / maxTotal) * 100) : 0;
      if (avgPct < rule.minGradePercent) {
        return null;
      }
    }

    if (rule.minAttendancePercent > 0) {
      const att = await db
        .select({ status: attendanceRecords.status })
        .from(attendanceRecords)
        .innerJoin(attendanceSessions, eq(attendanceRecords.sessionId, attendanceSessions.id))
        .where(
          and(
            eq(attendanceRecords.institutionId, params.institutionId),
            eq(attendanceSessions.courseId, params.courseId),
            eq(attendanceRecords.userId, params.userId),
          ),
        );
      const presentCount = att.filter((a) => a.status === 'present' || a.status === 'late').length;
      const pct = att.length > 0 ? Math.round((presentCount / att.length) * 100) : 0;
      if (pct < rule.minAttendancePercent) {
        return null;
      }
    }

    const cert = await issueCertificateRecord({
      institutionId: params.institutionId,
      courseId: params.courseId,
      userId: params.userId,
      templateId: rule.templateId,
      expiryDays: rule.expiryDays,
    });
    return cert.verificationCode;
  }

  if (!params.courseCertificateEligible) {
    return null;
  }

  const cert = await issueCertificateRecord({
    institutionId: params.institutionId,
    courseId: params.courseId,
    userId: params.userId,
  });
  return cert.verificationCode;
}
