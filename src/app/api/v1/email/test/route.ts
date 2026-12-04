import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { emailConfigs, emailDeliveryLogs } from '@/server/db/schema';
import { requirePermission, resolveTargetInstitutionId } from '@/server/auth/rbac';
import { verifyCsrf } from '@/server/auth/session';
import { requireModuleEnabled } from '@/server/modules/registry';
import {
  resolveInstitutionSmtpConfig,
  sendViaInstitutionProvider,
  verifySmtpConnection,
  type SmtpRuntimeConfig,
} from '@/server/email/provider';

const testSchema = z.object({
  action: z.enum(['verify', 'send_test']),
  recipientEmail: z.string().email().optional(),
  overrideConfig: z
    .object({
      providerType: z.enum(['smtp', 'console']).optional(),
      host: z.string().max(200).optional(),
      port: z.coerce.number().int().min(1).max(65535).optional(),
      authMethod: z.enum(['login', 'plain', 'cram-md5', 'none']).optional(),
      username: z.string().max(200).optional(),
      password: z.string().max(500).optional(),
      securityMode: z.enum(['starttls', 'tls', 'none']).optional(),
      senderEmail: z.string().max(200).optional(),
      senderName: z.string().max(120).optional(),
    })
    .optional(),
});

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
  const parsed = testSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid test request', details: parsed.error.flatten() }, { status: 400 });
  }

  const baseCfg = await resolveInstitutionSmtpConfig(target.institutionId);
  const ov = parsed.data.overrideConfig;
  const runtimeCfg: SmtpRuntimeConfig = {
    ...baseCfg,
    providerType: ov?.providerType ?? baseCfg.providerType,
    host: ov?.host !== undefined ? ov.host : baseCfg.host,
    port: ov?.port ?? baseCfg.port,
    authMethod: ov?.authMethod ?? baseCfg.authMethod,
    username: ov?.username !== undefined ? ov.username : baseCfg.username,
    password: ov?.password && ov.password.length > 0 ? ov.password : baseCfg.password,
    securityMode: ov?.securityMode ?? baseCfg.securityMode,
    senderEmail: ov?.senderEmail || baseCfg.senderEmail,
    senderName: ov?.senderName || baseCfg.senderName,
    enabled: ov ? true : baseCfg.enabled,
  };

  const db = getDb();

  if (parsed.data.action === 'verify') {
    const result = await verifySmtpConnection(runtimeCfg);
    await db
      .update(emailConfigs)
      .set({
        lastVerifiedAt: result.verified ? new Date() : undefined,
        lastTestError: result.verified ? null : (result.error ?? result.message),
        updatedAt: new Date(),
      })
      .where(eq(emailConfigs.institutionId, target.institutionId));

    return NextResponse.json(result, { status: result.verified ? 200 : 400 });
  }

  const toEmail = parsed.data.recipientEmail ?? auth.session.email;
  const sendRes = await sendViaInstitutionProvider(
    target.institutionId,
    {
      to: toEmail,
      subject: `[${runtimeCfg.senderName}] Acedra SMTP Diagnostic Test`,
      text: `This test message verifies outbound submission via ${runtimeCfg.providerType.toUpperCase()} for your institution.`,
      html: `<p>This diagnostic email confirms your Acedra installation can submit mail via <strong>${runtimeCfg.providerType.toUpperCase()}</strong>.</p><p>Note: relay acceptance confirms server handoff, not downstream inbox filtering.</p>`,
    },
    runtimeCfg,
  );

  await db.insert(emailDeliveryLogs).values({
    institutionId: target.institutionId,
    eventKey: 'system.smtp_test',
    recipientEmail: toEmail,
    subject: `[${runtimeCfg.senderName}] Acedra SMTP Diagnostic Test`,
    status: sendRes.accepted ? 'sent' : 'failed',
    attemptCount: 1,
    providerMessageId: sendRes.messageId || null,
    errorDetails: sendRes.accepted ? null : (sendRes.error ?? sendRes.response),
    sentAt: sendRes.accepted ? new Date() : null,
  });

  await db
    .update(emailConfigs)
    .set({
      lastVerifiedAt: sendRes.accepted && sendRes.providerType === 'smtp' ? new Date() : undefined,
      lastTestError: sendRes.accepted ? null : (sendRes.error ?? sendRes.response),
      updatedAt: new Date(),
    })
    .where(eq(emailConfigs.institutionId, target.institutionId));

  return NextResponse.json(
    {
      accepted: sendRes.accepted,
      providerType: sendRes.providerType,
      messageId: sendRes.messageId,
      response: sendRes.response,
      error: sendRes.error,
    },
    { status: sendRes.accepted ? 200 : 502 },
  );
}
