import { NextResponse, type NextRequest } from 'next/server';
import { desc, eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { auditLogs, users } from '@/server/db/schema';
import { requirePermission, resolveTargetInstitutionId } from '@/server/auth/rbac';

export async function GET(req: NextRequest) {
  const isGlobal = req.nextUrl.searchParams.get('scope') === 'platform';
  const requestedInst = req.nextUrl.searchParams.get('institutionId');

  if (isGlobal) {
    const auth = await requirePermission(req, 'platform.audit.view', { institutionId: null });
    if (!auth.ok) return auth.response;

    const db = getDb();
    const logs = await db
      .select({
        id: auditLogs.id,
        institutionId: auditLogs.institutionId,
        actorUserId: auditLogs.actorUserId,
        actorEmail: users.email,
        actorName: users.displayName,
        action: auditLogs.action,
        targetType: auditLogs.targetType,
        targetId: auditLogs.targetId,
        ipAddress: auditLogs.ipAddress,
        metadataJson: auditLogs.metadataJson,
        createdAt: auditLogs.createdAt,
      })
      .from(auditLogs)
      .leftJoin(users, eq(auditLogs.actorUserId, users.id))
      .orderBy(desc(auditLogs.createdAt))
      .limit(100);

    return NextResponse.json({ logs });
  }

  const auth = await requirePermission(req, 'audit.view', {
    institutionId: requestedInst ?? undefined,
  });
  if (!auth.ok) return auth.response;

  const target = resolveTargetInstitutionId(auth.session, requestedInst);
  if (!target.ok) return target.response;

  const limit = Math.min(200, Math.max(1, Number(req.nextUrl.searchParams.get('limit') ?? '100') || 100));
  const offset = Math.max(0, Number(req.nextUrl.searchParams.get('offset') ?? '0') || 0);

  const db = getDb();
  const logs = await db
    .select({
      id: auditLogs.id,
      institutionId: auditLogs.institutionId,
      actorUserId: auditLogs.actorUserId,
      actorEmail: users.email,
      actorName: users.displayName,
      action: auditLogs.action,
      targetType: auditLogs.targetType,
      targetId: auditLogs.targetId,
      ipAddress: auditLogs.ipAddress,
      metadataJson: auditLogs.metadataJson,
      createdAt: auditLogs.createdAt,
    })
    .from(auditLogs)
    .leftJoin(users, eq(auditLogs.actorUserId, users.id))
    .where(eq(auditLogs.institutionId, target.institutionId))
    .orderBy(desc(auditLogs.createdAt))
    .limit(limit)
    .offset(offset);

  return NextResponse.json({
    logs,
    pagination: {
      limit,
      offset,
      returned: logs.length,
      hasMore: logs.length === limit,
    },
  });
}
