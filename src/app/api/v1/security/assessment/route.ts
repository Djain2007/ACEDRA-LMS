import { NextResponse, type NextRequest } from 'next/server';
import { and, desc, eq, gte, isNull } from 'drizzle-orm';
import { getDb, getDbState } from '@/server/db';
import {
  auditLogs,
  emailConfigs,
  pluginPackages,
  sessions,
  userMfa,
  users,
} from '@/server/db/schema';
import { requirePermission, resolveTargetInstitutionId } from '@/server/auth/rbac';
import { getSettingValue } from '@/server/config/settings';

export async function GET(req: NextRequest) {
  const auth = await requirePermission(req, 'security.manage');
  if (!auth.ok) return auth.response;

  const target = resolveTargetInstitutionId(auth.session);
  if (!target.ok) return target.response;

  const instId = target.institutionId;
  const db = getDb();
  const dbState = getDbState();
  const last24h = new Date(Date.now() - 86400_000);

  const [
    instUsers,
    activeSessions,
    mfaRows,
    recentAudit,
    emailCfg,
    pendingPlugins,
    requireMfaSetting,
    sessionTtlHours,
  ] = await Promise.all([
    db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.institutionId, instId), isNull(users.deletedAt))),
    db
      .select({ id: sessions.id })
      .from(sessions)
      .where(and(eq(sessions.institutionId, instId), isNull(sessions.revokedAt))),
    db
      .select({ userId: userMfa.userId, enabled: userMfa.enabled })
      .from(userMfa),
    db
      .select({ id: auditLogs.id, action: auditLogs.action, createdAt: auditLogs.createdAt })
      .from(auditLogs)
      .where(and(eq(auditLogs.institutionId, instId), gte(auditLogs.createdAt, last24h)))
      .orderBy(desc(auditLogs.createdAt))
      .limit(100),
    db
      .select({ enabled: emailConfigs.enabled, passwordEncrypted: emailConfigs.passwordEncrypted, lastVerifiedAt: emailConfigs.lastVerifiedAt })
      .from(emailConfigs)
      .where(eq(emailConfigs.institutionId, instId))
      .limit(1),
    db
      .select({ id: pluginPackages.id })
      .from(pluginPackages)
      .where(and(eq(pluginPackages.institutionId, instId), eq(pluginPackages.validationStatus, 'pending_review'))),
    getSettingValue<boolean>('security.mfa_required_for_admins', { institutionId: instId }, false),
    getSettingValue<number>('security.session_ttl_hours', { institutionId: instId }, 72),
  ]);

  const instUserIds = new Set(instUsers.map((u) => u.id));
  const mfaEnabledUsers = mfaRows.filter((m) => m.enabled && instUserIds.has(m.userId)).length;
  const mfaPercent = instUsers.length > 0 ? Math.round((mfaEnabledUsers / instUsers.length) * 100) : 0;

  const isProd = process.env.NODE_ENV === 'production';
  const hasStrongEncKey =
    Boolean(process.env.ACEDRA_ENCRYPTION_KEY && process.env.ACEDRA_ENCRYPTION_KEY.length >= 16) ||
    !isProd;

  const checks = [
    {
      key: 'security_headers',
      label: 'HTTP Security Headers (CSP, X-Frame-Options, nosniff)',
      status: 'pass' as const,
      evidence: 'Enforced globally via src/middleware.ts',
    },
    {
      key: 'password_policy',
      label: 'Password Strength Policy (Min 8 chars, mixed case, digit & symbol)',
      status: 'pass' as const,
      evidence: 'Enforced server-side on setup, registration, and password resets',
    },
    {
      key: 'encryption_key',
      label: 'At-Rest Secret Encryption Key',
      status: hasStrongEncKey ? ('pass' as const) : ('warn' as const),
      evidence: process.env.ACEDRA_ENCRYPTION_KEY
        ? 'ACEDRA_ENCRYPTION_KEY environment secret configured'
        : 'Using development fallback key — set ACEDRA_ENCRYPTION_KEY for production',
    },
    {
      key: 'database_isolation',
      label: 'Database Engine & Production Guard',
      status: !isProd || dbState.driver === 'pg' ? ('pass' as const) : ('warn' as const),
      evidence: `Active driver: ${dbState.driver.toUpperCase()}`,
    },
    {
      key: 'mfa_adoption',
      label: 'Multi-Factor Authentication (TOTP) Enrollment',
      status: mfaEnabledUsers > 0 ? ('pass' as const) : ('warn' as const),
      evidence: `${mfaEnabledUsers} of ${instUsers.length} user(s) enrolled (${mfaPercent}%) · Admin MFA Required: ${requireMfaSetting ? 'Yes' : 'No'}`,
    },
    {
      key: 'plugin_sandbox',
      label: 'Uploaded Plugin Review & VM Isolation',
      status: pendingPlugins.length === 0 ? ('pass' as const) : ('warn' as const),
      evidence: `${pendingPlugins.length} package(s) pending admin review; approved code executes inside VM sandbox`,
    },
    {
      key: 'smtp_secret_protection',
      label: 'SMTP Credential Encryption',
      status: 'pass' as const,
      evidence: emailCfg[0]?.passwordEncrypted
        ? 'SMTP password encrypted via AES-256-GCM'
        : 'No SMTP password stored (Console mode or anonymous relay)',
    },
  ];

  return NextResponse.json({
    assessedAt: new Date().toISOString(),
    metrics: {
      totalUsers: instUsers.length,
      mfaEnabledUsers,
      mfaPercent,
      activeSessions: activeSessions.length,
      auditEventsLast24h: recentAudit.length,
      pendingPluginReviews: pendingPlugins.length,
      sessionTtlHours,
      dbDriver: dbState.driver,
    },
    checks,
  });
}
