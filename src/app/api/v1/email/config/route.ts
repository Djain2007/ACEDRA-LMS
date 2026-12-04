import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { emailConfigs } from '@/server/db/schema';
import { encryptSecret } from '@/server/auth/crypto';
import { requirePermission, resolveTargetInstitutionId } from '@/server/auth/rbac';
import { verifyCsrf, getClientIp } from '@/server/auth/session';
import { requireModuleEnabled } from '@/server/modules/registry';
import { recordAuditLog } from '@/server/audit/logger';

export async function GET(req: NextRequest) {
  const auth = await requirePermission(req, 'settings.manage');
  if (!auth.ok) return auth.response;

  const target = resolveTargetInstitutionId(auth.session);
  if (!target.ok) return target.response;

  const blocked = await requireModuleEnabled(target.institutionId, 'email_notifications');
  if (blocked) return blocked;

  const db = getDb();
  const [row] = await db
    .select()
    .from(emailConfigs)
    .where(eq(emailConfigs.institutionId, target.institutionId))
    .limit(1);

  if (!row) {
    return NextResponse.json({
      config: {
        providerType: 'console',
        host: '',
        port: 587,
        authMethod: 'login',
        username: '',
        hasPassword: false,
        securityMode: 'starttls',
        timeoutMs: 10000,
        senderEmail: '',
        senderName: '',
        replyToEmail: '',
        defaultFooter: '',
        defaultLanguage: 'en',
        enabled: false,
        lastVerifiedAt: null,
        lastTestError: null,
      },
    });
  }

  return NextResponse.json({
    config: {
      providerType: row.providerType,
      host: row.host ?? '',
      port: row.port,
      authMethod: row.authMethod,
      username: row.username ?? '',
      hasPassword: Boolean(row.passwordEncrypted),
      securityMode: row.securityMode,
      timeoutMs: row.timeoutMs,
      senderEmail: row.senderEmail ?? '',
      senderName: row.senderName ?? '',
      replyToEmail: row.replyToEmail ?? '',
      defaultFooter: row.defaultFooter ?? '',
      defaultLanguage: row.defaultLanguage,
      enabled: row.enabled,
      lastVerifiedAt: row.lastVerifiedAt,
      lastTestError: row.lastTestError,
    },
  });
}

const updateConfigSchema = z.object({
  providerType: z.enum(['smtp', 'console']).default('smtp'),
  host: z.string().max(200).optional(),
  port: z.coerce.number().int().min(1).max(65535).default(587),
  authMethod: z.enum(['login', 'plain', 'cram-md5', 'none']).default('login'),
  username: z.string().max(200).optional(),
  password: z.string().max(500).optional(),
  clearPassword: z.boolean().optional(),
  securityMode: z.enum(['starttls', 'tls', 'none']).default('starttls'),
  timeoutMs: z.coerce.number().int().min(1000).max(60000).default(10000),
  senderEmail: z.string().email().optional().or(z.literal('')),
  senderName: z.string().max(120).optional(),
  replyToEmail: z.string().email().optional().or(z.literal('')),
  defaultFooter: z.string().max(500).optional(),
  defaultLanguage: z.string().min(2).max(10).default('en'),
  enabled: z.boolean().default(true),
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
  const parsed = updateConfigSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid SMTP configuration', details: parsed.error.flatten() }, { status: 400 });
  }

  const d = parsed.data;
  if (d.enabled && d.providerType === 'smtp' && !d.host?.trim()) {
    return NextResponse.json({ error: 'SMTP host is required when SMTP delivery is enabled' }, { status: 400 });
  }

  const db = getDb();
  const [existing] = await db
    .select()
    .from(emailConfigs)
    .where(eq(emailConfigs.institutionId, target.institutionId))
    .limit(1);

  const nextPasswordEncrypted = d.clearPassword
    ? null
    : d.password && d.password.length > 0
      ? encryptSecret(d.password)
      : (existing?.passwordEncrypted ?? null);

  await db
    .insert(emailConfigs)
    .values({
      institutionId: target.institutionId,
      providerType: d.providerType,
      host: d.host?.trim() || null,
      port: d.port,
      authMethod: d.authMethod,
      username: d.username?.trim() || null,
      passwordEncrypted: nextPasswordEncrypted,
      securityMode: d.securityMode,
      timeoutMs: d.timeoutMs,
      senderEmail: d.senderEmail?.trim() || null,
      senderName: d.senderName?.trim() || null,
      replyToEmail: d.replyToEmail?.trim() || null,
      defaultFooter: d.defaultFooter?.trim() || null,
      defaultLanguage: d.defaultLanguage,
      enabled: d.enabled,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: emailConfigs.institutionId,
      set: {
        providerType: d.providerType,
        host: d.host?.trim() || null,
        port: d.port,
        authMethod: d.authMethod,
        username: d.username?.trim() || null,
        passwordEncrypted: nextPasswordEncrypted,
        securityMode: d.securityMode,
        timeoutMs: d.timeoutMs,
        senderEmail: d.senderEmail?.trim() || null,
        senderName: d.senderName?.trim() || null,
        replyToEmail: d.replyToEmail?.trim() || null,
        defaultFooter: d.defaultFooter?.trim() || null,
        defaultLanguage: d.defaultLanguage,
        enabled: d.enabled,
        updatedAt: new Date(),
      },
    });

  await recordAuditLog({
    institutionId: target.institutionId,
    actorUserId: auth.session.userId,
    action: 'email_config.updated',
    targetType: 'email_config',
    ipAddress: getClientIp(req),
    metadata: {
      providerType: d.providerType,
      host: d.host?.trim() || null,
      port: d.port,
      securityMode: d.securityMode,
      enabled: d.enabled,
    },
  });

  return NextResponse.json({
    saved: true,
    hasPassword: Boolean(nextPasswordEncrypted),
  });
}
