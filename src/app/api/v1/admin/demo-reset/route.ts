import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requirePermission } from '@/server/auth/rbac';
import { verifyCsrf } from '@/server/auth/session';
import { getPersistedInstallationState } from '@/server/auth/tenancy';
import { resetDemoData } from '@/server/db/reset-demo';
import { recordAuditLog } from '@/server/audit/logger';

const bodySchema = z.object({
  confirmPhrase: z.literal('RESET DEMO DATA'),
});

export async function POST(req: NextRequest) {
  if (process.env.NODE_ENV === 'production') {
    return NextResponse.json(
      { error: 'Demo data reset is disabled in production environments.' },
      { status: 403 },
    );
  }

  if (!verifyCsrf(req)) {
    return NextResponse.json({ error: 'Invalid origin' }, { status: 403 });
  }

  const installState = await getPersistedInstallationState();
  const requiredPerm =
    installState.deploymentMode === 'multi' ? 'platform.institutions.manage' : 'settings.manage';

  const guard = await requirePermission(req, requiredPerm);
  if (!guard.ok) return guard.response;

  const json = await req.json().catch(() => null);
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Please confirm by sending confirmPhrase: "RESET DEMO DATA".' },
      { status: 400 },
    );
  }

  const actorUserId = guard.session.userId;
  const actorInstitutionId = guard.session.institutionId;

  const result = await resetDemoData({ confirmed: true, dryRun: false, createBackup: true });

  const removedIds = new Set(result.removedInstitutions.map((i) => i.id));
  const currentUserRemoved = actorInstitutionId ? removedIds.has(actorInstitutionId) : false;

  if (actorInstitutionId && !currentUserRemoved && result.remainingInstitutions.length > 0) {
    await recordAuditLog({
      institutionId: actorInstitutionId,
      actorUserId,
      action: 'installation.demo_reset',
      targetType: 'installation',
      metadata: {
        removedCount: result.removedInstitutions.length,
        removedSlugs: result.removedInstitutions.map((i) => i.slug),
      },
    });
  }

  const res = NextResponse.json(result);
  if (currentUserRemoved || result.setupRequired) {
    res.cookies.delete('acedra_session');
  }
  return res;
}
