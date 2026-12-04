import { NextResponse, type NextRequest } from 'next/server';
import { desc, eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import {
  auditLogs,
  brandingConfigs,
  courses,
  enrollments,
  institutionModules,
  institutions,
  issuedCertificates,
  orgUnits,
  users,
} from '@/server/db/schema';
import { requirePermission, resolveTargetInstitutionId } from '@/server/auth/rbac';
import { getClientIp } from '@/server/auth/session';
import { requireModuleEnabled } from '@/server/modules/registry';
import { recordAuditLog } from '@/server/audit/logger';

export async function GET(req: NextRequest) {
  const auth = await requirePermission(req, 'reports.export');
  if (!auth.ok) return auth.response;

  const target = resolveTargetInstitutionId(auth.session);
  if (!target.ok) return target.response;

  const instId = target.institutionId;
  const blocked = await requireModuleEnabled(instId, 'reports');
  if (blocked) return blocked;

  const db = getDb();
  const [instRows, brandingRows, moduleRows, orgUnitRows, userRows, courseRows, enrRows, certRows, auditRows] =
    await Promise.all([
      db.select().from(institutions).where(eq(institutions.id, instId)).limit(1),
      db.select().from(brandingConfigs).where(eq(brandingConfigs.institutionId, instId)).limit(1),
      db.select().from(institutionModules).where(eq(institutionModules.institutionId, instId)),
      db.select().from(orgUnits).where(eq(orgUnits.institutionId, instId)),
      db
        .select({
          id: users.id,
          email: users.email,
          displayName: users.displayName,
          status: users.status,
          emailVerified: users.emailVerified,
          createdAt: users.createdAt,
        })
        .from(users)
        .where(eq(users.institutionId, instId)),
      db.select().from(courses).where(eq(courses.institutionId, instId)),
      db.select().from(enrollments).where(eq(enrollments.institutionId, instId)),
      db.select().from(issuedCertificates).where(eq(issuedCertificates.institutionId, instId)),
      db
        .select({
          id: auditLogs.id,
          action: auditLogs.action,
          targetType: auditLogs.targetType,
          targetId: auditLogs.targetId,
          createdAt: auditLogs.createdAt,
        })
        .from(auditLogs)
        .where(eq(auditLogs.institutionId, instId))
        .orderBy(desc(auditLogs.createdAt))
        .limit(200),
    ]);

  await recordAuditLog({
    institutionId: instId,
    actorUserId: auth.session.userId,
    action: 'institution.data_exported',
    targetType: 'institution',
    targetId: instId,
    ipAddress: getClientIp(req),
    metadata: {
      usersCount: userRows.length,
      coursesCount: courseRows.length,
      enrollmentsCount: enrRows.length,
      certificatesCount: certRows.length,
    },
  });

  const payload = {
    exportedAt: new Date().toISOString(),
    institution: instRows[0] ?? null,
    branding: brandingRows[0] ?? null,
    modules: moduleRows,
    orgUnits: orgUnitRows,
    users: userRows,
    courses: courseRows,
    enrollments: enrRows,
    issuedCertificates: certRows,
    recentAuditLogs: auditRows,
  };

  return new NextResponse(JSON.stringify(payload, null, 2), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="acedra-export-${instRows[0]?.slug ?? 'institution'}.json"`,
      'Cache-Control': 'private, no-store',
    },
  });
}
