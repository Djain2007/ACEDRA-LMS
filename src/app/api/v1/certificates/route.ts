import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { getDb } from '@/server/db';
import {
  awardedBadges,
  badges,
  brandingConfigs,
  certificateIssuanceRules,
  certificateTemplates,
  certificateVerificationLogs,
  courses,
  enrollments,
  institutions,
  issuedCertificates,
} from '@/server/db/schema';
import { requireAuth, requirePermission, resolveTargetInstitutionId } from '@/server/auth/rbac';
import { verifyCsrf, getClientIp } from '@/server/auth/session';
import { buildOpenBadgeCredential } from '@/server/standards';
import { requireModuleEnabled } from '@/server/modules/registry';
import { issueCertificateRecord } from '@/server/certificates/issuance';
import { recordAuditLog } from '@/server/audit/logger';

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;

  const target = resolveTargetInstitutionId(auth.session);
  if (!target.ok) return target.response;

  const modBlocked = await requireModuleEnabled(target.institutionId, 'certificates');
  if (modBlocked) return modBlocked;

  const db = getDb();
  const canManage = (await requirePermission(req, 'certificates.manage', { institutionId: target.institutionId })).ok;
  const canIssue = canManage || (await requirePermission(req, 'certificates.issue', { institutionId: target.institutionId })).ok;

  const [templates, issued, badgeList, myBadges, instRow, brandingRow, courseRows, ruleRows] = await Promise.all([
    db
      .select()
      .from(certificateTemplates)
      .where(and(eq(certificateTemplates.institutionId, target.institutionId), eq(certificateTemplates.isArchived, false))),
    canIssue
      ? db
          .select()
          .from(issuedCertificates)
          .where(eq(issuedCertificates.institutionId, target.institutionId))
          .orderBy(desc(issuedCertificates.issuedAt))
      : db
          .select()
          .from(issuedCertificates)
          .where(
            and(
              eq(issuedCertificates.institutionId, target.institutionId),
              eq(issuedCertificates.userId, auth.session.userId),
            ),
          )
          .orderBy(desc(issuedCertificates.issuedAt)),
    db.select().from(badges).where(eq(badges.institutionId, target.institutionId)),
    db
      .select({ awarded: awardedBadges, badge: badges })
      .from(awardedBadges)
      .innerJoin(badges, eq(awardedBadges.badgeId, badges.id))
      .where(
        and(
          eq(awardedBadges.institutionId, target.institutionId),
          eq(awardedBadges.userId, auth.session.userId),
        ),
      ),
    db.select({ name: institutions.name }).from(institutions).where(eq(institutions.id, target.institutionId)).limit(1),
    db.select().from(brandingConfigs).where(eq(brandingConfigs.institutionId, target.institutionId)).limit(1),
    canIssue
      ? db.select({ id: courses.id, code: courses.code, title: courses.title }).from(courses).where(eq(courses.institutionId, target.institutionId))
      : Promise.resolve([]),
    canIssue
      ? db.select().from(certificateIssuanceRules).where(eq(certificateIssuanceRules.institutionId, target.institutionId))
      : Promise.resolve([]),
  ]);

  const certIds = issued.map((c) => c.id);
  const verificationLogs =
    canManage && certIds.length > 0
      ? await db
          .select()
          .from(certificateVerificationLogs)
          .where(inArray(certificateVerificationLogs.certificateId, certIds))
          .orderBy(desc(certificateVerificationLogs.checkedAt))
          .limit(100)
      : [];

  const now = Date.now();
  const summary = {
    totalIssued: issued.length,
    activeCount: issued.filter((c) => c.status === 'active' && (!c.expiresAt || new Date(c.expiresAt).getTime() > now)).length,
    revokedCount: issued.filter((c) => c.status === 'revoked').length,
    expiredCount: issued.filter((c) => c.status === 'active' && c.expiresAt && new Date(c.expiresAt).getTime() <= now).length,
    templateCount: templates.length,
    ruleCount: ruleRows.length,
    verificationChecksCount: verificationLogs.length,
  };

  return NextResponse.json({
    templates,
    issued,
    certificates: issued,
    rules: ruleRows,
    verificationLogs,
    courses: courseRows,
    summary,
    institutionName: brandingRow[0]?.displayName ?? instRow[0]?.name ?? 'Acedra Institution',
    primaryColor: brandingRow[0]?.primaryColor ?? '#172B4D',
    accentColor: brandingRow[0]?.accentColor ?? '#2563EB',
    badges: badgeList,
    awardedBadges: myBadges.map((m) => ({
      ...m.awarded,
      badge: m.badge,
      openBadgeJson: buildOpenBadgeCredential({
        id: m.awarded.id,
        recipientEmail: auth.session.email,
        recipientName: auth.session.displayName,
        badgeName: m.badge.name,
        badgeDescription: m.badge.description,
        criteriaText: m.badge.criteriaText,
        issuerName: brandingRow[0]?.displayName ?? instRow[0]?.name ?? 'Acedra Institution',
        issuerUrl: req.nextUrl.origin || 'http://localhost:3000',
        issuedAt: m.awarded.awardedAt.toISOString(),
      }),
    })),
  });
}

const certActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('create_template'),
    name: z.string().min(2).max(120),
    titleText: z.string().min(2).max(160),
    subtitleText: z.string().min(2).max(160).default('This certifies that'),
    bodyTemplate: z.string().min(5).max(1000),
    signatoryName: z.string().min(2).max(120),
    signatoryTitle: z.string().min(2).max(120),
    accentColor: z.string().default('#172B4D'),
    pageSize: z.enum(['A4', 'LETTER']).default('A4'),
    orientation: z.enum(['landscape', 'portrait']).default('landscape'),
    sealText: z.string().max(40).default('OFFICIAL SEAL'),
    isDefault: z.boolean().default(false),
  }),
  z.object({
    action: z.literal('update_template'),
    templateId: z.string().uuid(),
    name: z.string().min(2).max(120).optional(),
    titleText: z.string().min(2).max(160).optional(),
    subtitleText: z.string().min(2).max(160).optional(),
    bodyTemplate: z.string().min(5).max(1000).optional(),
    signatoryName: z.string().min(2).max(120).optional(),
    signatoryTitle: z.string().min(2).max(120).optional(),
    accentColor: z.string().optional(),
    pageSize: z.enum(['A4', 'LETTER']).optional(),
    orientation: z.enum(['landscape', 'portrait']).optional(),
    sealText: z.string().max(40).optional(),
    isDefault: z.boolean().optional(),
  }),
  z.object({
    action: z.literal('delete_template'),
    templateId: z.string().uuid(),
  }),
  z.object({
    action: z.literal('issue'),
    courseId: z.string().uuid(),
    userId: z.string().uuid(),
    templateId: z.string().uuid().optional(),
    expiryDays: z.number().int().positive().max(3650).nullable().optional(),
  }),
  z.object({
    action: z.literal('bulk_issue'),
    courseId: z.string().uuid(),
    templateId: z.string().uuid().optional(),
    completedOnly: z.boolean().default(true),
  }),
  z.object({
    action: z.literal('reissue'),
    certificateId: z.string().uuid(),
    templateId: z.string().uuid().optional(),
  }),
  z.object({
    action: z.literal('revoke'),
    certificateId: z.string().uuid(),
    reason: z.string().min(2).max(300),
  }),
  z.object({
    action: z.literal('upsert_rule'),
    ruleId: z.string().uuid().optional(),
    courseId: z.string().uuid().nullable().optional(),
    templateId: z.string().uuid().nullable().optional(),
    autoIssue: z.boolean().default(true),
    requireCourseCompletion: z.boolean().default(true),
    minGradePercent: z.number().int().min(0).max(100).default(0),
    minAttendancePercent: z.number().int().min(0).max(100).default(0),
    requireAssessments: z.boolean().default(false),
    requireAdminApproval: z.boolean().default(false),
    expiryDays: z.number().int().positive().max(3650).nullable().optional(),
  }),
  z.object({
    action: z.literal('delete_rule'),
    ruleId: z.string().uuid(),
  }),
  z.object({
    action: z.literal('create_badge'),
    name: z.string().min(2).max(100),
    description: z.string().min(2).max(400),
    criteriaText: z.string().min(2).max(400),
  }),
]);

export async function POST(req: NextRequest) {
  if (!verifyCsrf(req)) {
    return NextResponse.json({ error: 'Invalid origin' }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const parsed = certActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid certificate payload', details: parsed.error.flatten() }, { status: 400 });
  }

  const action = parsed.data.action;
  const permNeeded =
    action === 'revoke'
      ? 'certificates.revoke'
      : action === 'issue' || action === 'bulk_issue' || action === 'reissue'
        ? 'certificates.issue'
        : 'certificates.manage';

  const auth = await requirePermission(req, permNeeded);
  if (!auth.ok) return auth.response;

  const target = resolveTargetInstitutionId(auth.session);
  if (!target.ok) return target.response;
  const instId = target.institutionId;

  const modBlocked = await requireModuleEnabled(instId, 'certificates');
  if (modBlocked) return modBlocked;

  const db = getDb();
  const d = parsed.data;

  if (d.action === 'create_template') {
    const [tpl] = await db
      .insert(certificateTemplates)
      .values({
        institutionId: instId,
        name: d.name.trim(),
        titleText: d.titleText.trim(),
        subtitleText: d.subtitleText.trim(),
        bodyTemplate: d.bodyTemplate.trim(),
        signatoryName: d.signatoryName.trim(),
        signatoryTitle: d.signatoryTitle.trim(),
        accentColor: d.accentColor,
        pageSize: d.pageSize,
        orientation: d.orientation,
        sealText: d.sealText,
        isDefault: d.isDefault,
      })
      .returning();
    return NextResponse.json({ template: tpl }, { status: 201 });
  }

  if (d.action === 'update_template') {
    const [existing] = await db
      .select()
      .from(certificateTemplates)
      .where(and(eq(certificateTemplates.id, d.templateId), eq(certificateTemplates.institutionId, instId)))
      .limit(1);
    if (!existing) return NextResponse.json({ error: 'Template not found' }, { status: 404 });

    const [updated] = await db
      .update(certificateTemplates)
      .set({
        name: d.name?.trim() ?? existing.name,
        titleText: d.titleText?.trim() ?? existing.titleText,
        subtitleText: d.subtitleText?.trim() ?? existing.subtitleText,
        bodyTemplate: d.bodyTemplate?.trim() ?? existing.bodyTemplate,
        signatoryName: d.signatoryName?.trim() ?? existing.signatoryName,
        signatoryTitle: d.signatoryTitle?.trim() ?? existing.signatoryTitle,
        accentColor: d.accentColor ?? existing.accentColor,
        pageSize: d.pageSize ?? existing.pageSize,
        orientation: d.orientation ?? existing.orientation,
        sealText: d.sealText ?? existing.sealText,
        isDefault: d.isDefault ?? existing.isDefault,
      })
      .where(eq(certificateTemplates.id, existing.id))
      .returning();
    return NextResponse.json({ template: updated });
  }

  if (d.action === 'delete_template') {
    await db
      .update(certificateTemplates)
      .set({ isArchived: true })
      .where(and(eq(certificateTemplates.id, d.templateId), eq(certificateTemplates.institutionId, instId)));
    return NextResponse.json({ ok: true });
  }

  if (d.action === 'upsert_rule') {
    if (d.templateId) {
      const [tpl] = await db
        .select({ id: certificateTemplates.id })
        .from(certificateTemplates)
        .where(and(eq(certificateTemplates.id, d.templateId), eq(certificateTemplates.institutionId, instId)))
        .limit(1);
      if (!tpl) return NextResponse.json({ error: 'Certificate template not found in this institution' }, { status: 404 });
    }
    if (d.courseId) {
      const [c] = await db
        .select({ id: courses.id })
        .from(courses)
        .where(and(eq(courses.id, d.courseId), eq(courses.institutionId, instId)))
        .limit(1);
      if (!c) return NextResponse.json({ error: 'Course not found in this institution' }, { status: 404 });
    }
    if (d.ruleId) {
      const [updated] = await db
        .update(certificateIssuanceRules)
        .set({
          courseId: d.courseId ?? null,
          templateId: d.templateId ?? null,
          autoIssue: d.autoIssue,
          requireCourseCompletion: d.requireCourseCompletion,
          minGradePercent: d.minGradePercent,
          minAttendancePercent: d.minAttendancePercent,
          requireAssessments: d.requireAssessments,
          requireAdminApproval: d.requireAdminApproval,
          expiryDays: d.expiryDays ?? null,
          updatedAt: new Date(),
        })
        .where(and(eq(certificateIssuanceRules.id, d.ruleId), eq(certificateIssuanceRules.institutionId, instId)))
        .returning();
      return NextResponse.json({ rule: updated });
    }
    const [created] = await db
      .insert(certificateIssuanceRules)
      .values({
        institutionId: instId,
        courseId: d.courseId ?? null,
        templateId: d.templateId ?? null,
        autoIssue: d.autoIssue,
        requireCourseCompletion: d.requireCourseCompletion,
        minGradePercent: d.minGradePercent,
        minAttendancePercent: d.minAttendancePercent,
        requireAssessments: d.requireAssessments,
        requireAdminApproval: d.requireAdminApproval,
        expiryDays: d.expiryDays ?? null,
      })
      .returning();
    return NextResponse.json({ rule: created }, { status: 201 });
  }

  if (d.action === 'delete_rule') {
    await db
      .delete(certificateIssuanceRules)
      .where(and(eq(certificateIssuanceRules.id, d.ruleId), eq(certificateIssuanceRules.institutionId, instId)));
    return NextResponse.json({ ok: true });
  }

  if (d.action === 'create_badge') {
    const [badge] = await db
      .insert(badges)
      .values({
        institutionId: instId,
        name: d.name.trim(),
        description: d.description.trim(),
        criteriaText: d.criteriaText.trim(),
      })
      .returning();
    return NextResponse.json({ badge }, { status: 201 });
  }

  if (d.action === 'revoke') {
    const [updated] = await db
      .update(issuedCertificates)
      .set({
        status: 'revoked',
        revokedReason: d.reason.trim(),
        revokedAt: new Date(),
      })
      .where(and(eq(issuedCertificates.id, d.certificateId), eq(issuedCertificates.institutionId, instId)))
      .returning();
    if (!updated) return NextResponse.json({ error: 'Certificate not found' }, { status: 404 });

    await recordAuditLog({
      institutionId: instId,
      actorUserId: auth.session.userId,
      action: 'certificate.revoked',
      targetType: 'certificate',
      targetId: updated.id,
      ipAddress: getClientIp(req),
      metadata: { verificationCode: updated.verificationCode, reason: d.reason },
    });
    return NextResponse.json({ ok: true, certificate: updated });
  }

  if (d.action === 'reissue') {
    const [existing] = await db
      .select()
      .from(issuedCertificates)
      .where(and(eq(issuedCertificates.id, d.certificateId), eq(issuedCertificates.institutionId, instId)))
      .limit(1);
    if (!existing) return NextResponse.json({ error: 'Certificate not found' }, { status: 404 });
    if (d.templateId) {
      const [tpl] = await db
        .select({ id: certificateTemplates.id })
        .from(certificateTemplates)
        .where(and(eq(certificateTemplates.id, d.templateId), eq(certificateTemplates.institutionId, instId)))
        .limit(1);
      if (!tpl) return NextResponse.json({ error: 'Certificate template not found in this institution' }, { status: 404 });
    }

    const reissued = await issueCertificateRecord({
      institutionId: instId,
      courseId: existing.courseId,
      userId: existing.userId,
      templateId: d.templateId ?? existing.templateId,
      reissuedFromId: existing.id,
    });
    await recordAuditLog({
      institutionId: instId,
      actorUserId: auth.session.userId,
      action: 'certificate.reissued',
      targetType: 'certificate',
      targetId: reissued.id,
      ipAddress: getClientIp(req),
      metadata: { previousCode: existing.verificationCode, newCode: reissued.verificationCode },
    });
    return NextResponse.json({ certificate: reissued }, { status: 201 });
  }

  if (d.action === 'bulk_issue') {
    const enrs = await db
      .select({ userId: enrollments.userId, progressPercent: enrollments.progressPercent, status: enrollments.status })
      .from(enrollments)
      .where(and(eq(enrollments.institutionId, instId), eq(enrollments.courseId, d.courseId)));

    const eligible = d.completedOnly
      ? enrs.filter((e) => e.progressPercent >= 100 || e.status === 'completed')
      : enrs;

    const issuedList = [];
    for (const e of eligible) {
      const cert = await issueCertificateRecord({
        institutionId: instId,
        courseId: d.courseId,
        userId: e.userId,
        templateId: d.templateId,
      });
      issuedList.push(cert);
    }

    await recordAuditLog({
      institutionId: instId,
      actorUserId: auth.session.userId,
      action: 'certificate.bulk_issued',
      targetType: 'course',
      targetId: d.courseId,
      ipAddress: getClientIp(req),
      metadata: { count: issuedList.length },
    });

    return NextResponse.json({ issuedCount: issuedList.length, certificates: issuedList }, { status: 201 });
  }

  // Single issue
  try {
    const cert = await issueCertificateRecord({
      institutionId: instId,
      courseId: d.courseId,
      userId: d.userId,
      templateId: d.templateId,
      expiryDays: d.expiryDays,
    });
    return NextResponse.json({ certificate: cert }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to issue certificate' },
      { status: 404 },
    );
  }
}
