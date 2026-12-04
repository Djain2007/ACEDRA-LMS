import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { and, asc, eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { brandingConfigs, emailTemplates, institutions } from '@/server/db/schema';
import { requirePermission, resolveTargetInstitutionId } from '@/server/auth/rbac';
import { verifyCsrf, getClientIp } from '@/server/auth/session';
import { requireModuleEnabled } from '@/server/modules/registry';
import {
  POLICY_DEFINITION_MAP,
  ensureInstitutionEmailDefaults,
  renderEmailTemplate,
  stripDangerousHtml,
  validateTemplateVariables,
} from '@/server/email/templates';
import { recordAuditLog } from '@/server/audit/logger';

export async function GET(req: NextRequest) {
  const auth = await requirePermission(req, 'settings.manage');
  if (!auth.ok) return auth.response;

  const target = resolveTargetInstitutionId(auth.session);
  if (!target.ok) return target.response;

  const blocked = await requireModuleEnabled(target.institutionId, 'email_notifications');
  if (blocked) return blocked;

  await ensureInstitutionEmailDefaults(target.institutionId);
  const db = getDb();

  const templates = await db
    .select()
    .from(emailTemplates)
    .where(eq(emailTemplates.institutionId, target.institutionId))
    .orderBy(asc(emailTemplates.templateKey));

  return NextResponse.json({
    templates: templates.map((t) => ({
      ...t,
      allowedVariables: POLICY_DEFINITION_MAP.get(t.templateKey)?.allowedVariables ?? [],
      label: POLICY_DEFINITION_MAP.get(t.templateKey)?.label ?? t.templateKey,
      category: POLICY_DEFINITION_MAP.get(t.templateKey)?.category ?? 'general',
    })),
  });
}

const putTemplateSchema = z.object({
  templateKey: z.string().min(2).max(120),
  language: z.string().min(2).max(10).default('en'),
  subject: z.string().min(2).max(200),
  htmlBody: z.string().min(2).max(30000),
  textBody: z.string().min(2).max(20000),
  senderNameOverride: z.string().max(120).nullable().optional(),
});

export async function PUT(req: NextRequest) {
  if (!verifyCsrf(req)) {
    return NextResponse.json({ error: 'Invalid origin' }, { status: 403 });
  }

  const auth = await requirePermission(req, 'settings.manage');
  if (!auth.ok) return auth.response;

  const target = resolveTargetInstitutionId(auth.session);
  if (!target.ok) return target.response;

  const blocked = await requireModuleEnabled(target.institutionId, 'email_notifications');
  if (blocked) return blocked;

  const body = await req.json().catch(() => null);
  const parsed = putTemplateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid template payload', details: parsed.error.flatten() }, { status: 400 });
  }

  const d = parsed.data;
  const varCheck = validateTemplateVariables(d.templateKey, d.subject, d.htmlBody, d.textBody);
  if (!varCheck.valid) {
    return NextResponse.json(
      {
        error: `Unsupported template variable(s): ${varCheck.unknownVariables.join(', ')}. Allowed: ${varCheck.allowedVariables.join(', ')}`,
      },
      { status: 400 },
    );
  }

  const cleanHtml = stripDangerousHtml(d.htmlBody);
  const db = getDb();

  const [saved] = await db
    .insert(emailTemplates)
    .values({
      institutionId: target.institutionId,
      templateKey: d.templateKey,
      language: d.language,
      subject: d.subject.trim(),
      htmlBody: cleanHtml,
      textBody: d.textBody,
      senderNameOverride: d.senderNameOverride?.trim() || null,
      isCustomized: true,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: [emailTemplates.institutionId, emailTemplates.templateKey, emailTemplates.language],
      set: {
        subject: d.subject.trim(),
        htmlBody: cleanHtml,
        textBody: d.textBody,
        senderNameOverride: d.senderNameOverride?.trim() || null,
        isCustomized: true,
        updatedAt: new Date(),
      },
    })
    .returning();

  await recordAuditLog({
    institutionId: target.institutionId,
    actorUserId: auth.session.userId,
    action: 'email_template.updated',
    targetType: 'email_template',
    targetId: saved!.id,
    ipAddress: getClientIp(req),
    metadata: { templateKey: d.templateKey, language: d.language },
  });

  return NextResponse.json({ template: saved });
}

const postActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('preview'),
    templateKey: z.string().min(2),
    subject: z.string().optional(),
    htmlBody: z.string().optional(),
    textBody: z.string().optional(),
    variables: z.record(z.string()).optional(),
  }),
  z.object({
    action: z.literal('reset_default'),
    templateKey: z.string().min(2),
    language: z.string().default('en'),
  }),
]);

export async function POST(req: NextRequest) {
  if (!verifyCsrf(req)) {
    return NextResponse.json({ error: 'Invalid origin' }, { status: 403 });
  }

  const auth = await requirePermission(req, 'settings.manage');
  if (!auth.ok) return auth.response;

  const target = resolveTargetInstitutionId(auth.session);
  if (!target.ok) return target.response;

  const blocked = await requireModuleEnabled(target.institutionId, 'email_notifications');
  if (blocked) return blocked;

  const body = await req.json().catch(() => null);
  const parsed = postActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid template action' }, { status: 400 });
  }

  const db = getDb();

  if (parsed.data.action === 'reset_default') {
    const def = POLICY_DEFINITION_MAP.get(parsed.data.templateKey);
    if (!def) {
      return NextResponse.json({ error: 'No built-in default template found for key' }, { status: 404 });
    }
    const [restored] = await db
      .update(emailTemplates)
      .set({
        subject: def.subject,
        htmlBody: def.htmlBody,
        textBody: def.textBody,
        senderNameOverride: null,
        isCustomized: false,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(emailTemplates.institutionId, target.institutionId),
          eq(emailTemplates.templateKey, parsed.data.templateKey),
          eq(emailTemplates.language, parsed.data.language),
        ),
      )
      .returning();

    return NextResponse.json({ template: restored });
  }

  const [inst, branding, stored] = await Promise.all([
    db.select({ name: institutions.name }).from(institutions).where(eq(institutions.id, target.institutionId)).limit(1),
    db.select().from(brandingConfigs).where(eq(brandingConfigs.institutionId, target.institutionId)).limit(1),
    db
      .select()
      .from(emailTemplates)
      .where(
        and(
          eq(emailTemplates.institutionId, target.institutionId),
          eq(emailTemplates.templateKey, parsed.data.templateKey),
        ),
      )
      .limit(1),
  ]);

  const appOrigin = (process.env.ACEDRA_APP_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
  const sampleVars: Record<string, string> = {
    institutionName: branding[0]?.displayName ?? inst[0]?.name ?? 'Your Organization',
    recipientName: 'Recipient Name',
    recipientEmail: auth.session.email,
    actionUrl: `${appOrigin}/learn`,
    courseTitle: 'Sample Course Title',
    courseCode: 'COURSE-001',
    assignmentTitle: 'Course Assignment',
    quizTitle: 'Module 1 Assessment',
    score: '94 / 100',
    grade: 'A',
    feedback: 'Clear analysis and complete submission.',
    dueDate: new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 10),
    verificationCode: 'ACD-PREVIEW-0000',
    certificateUrl: `${appOrigin}/verify/ACD-PREVIEW-0000`,
    resetLink: `${appOrigin}/reset-password?token=preview`,
    verificationLink: `${appOrigin}/verify-email?token=preview`,
    inviteLink: `${appOrigin}/login`,
    expiresAt: new Date(Date.now() + 86400_000).toISOString().slice(0, 16).replace('T', ' ') + ' UTC',
    announcementTitle: 'Schedule Update',
    announcementBody: 'Updated session hours are now posted on your learning calendar.',
    threadSubject: 'Course Discussion Thread',
    senderName: 'Program Administration',
    reason: 'Administrator security review',
    reportTitle: 'Organization Enrollment Summary',
    badgeName: 'Course Completion Credential',
    roleName: 'Instructor',
    attendancePercent: '85',
    sessionTime: 'Thursday 15:00 UTC',
    lessonTitle: 'Module 1 Overview',
    ...(parsed.data.variables ?? {}),
  };

  const rendered = renderEmailTemplate({
    eventKey: parsed.data.templateKey,
    subject: parsed.data.subject ?? stored[0]?.subject ?? 'Preview',
    htmlBody: parsed.data.htmlBody ?? stored[0]?.htmlBody ?? '<p>Preview</p>',
    textBody: parsed.data.textBody ?? stored[0]?.textBody ?? 'Preview',
    variables: sampleVars,
    branding: {
      institutionName: branding[0]?.displayName ?? inst[0]?.name,
      primaryColor: branding[0]?.primaryColor,
      headerHtml: branding[0]?.emailHeaderHtml,
      footerText: branding[0]?.footerText,
    },
  });

  return NextResponse.json({ rendered });
}
