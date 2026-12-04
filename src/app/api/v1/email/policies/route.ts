import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { and, asc, eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { emailNotificationPolicies } from '@/server/db/schema';
import { requirePermission, resolveTargetInstitutionId } from '@/server/auth/rbac';
import { verifyCsrf, getClientIp } from '@/server/auth/session';
import { requireModuleEnabled } from '@/server/modules/registry';
import { ensureInstitutionEmailDefaults } from '@/server/email/templates';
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
  const policies = await db
    .select()
    .from(emailNotificationPolicies)
    .where(eq(emailNotificationPolicies.institutionId, target.institutionId))
    .orderBy(asc(emailNotificationPolicies.category), asc(emailNotificationPolicies.eventKey));

  return NextResponse.json({ policies });
}

const patchPolicySchema = z.object({
  eventKey: z.string().min(2).max(120),
  enabled: z.boolean().optional(),
  emailEnabled: z.boolean().optional(),
  inAppEnabled: z.boolean().optional(),
  recipientRolesJson: z.array(z.string().min(1)).optional(),
});

export async function PATCH(req: NextRequest) {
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
  const parsed = patchPolicySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid notification policy payload' }, { status: 400 });
  }

  await ensureInstitutionEmailDefaults(target.institutionId);
  const db = getDb();

  const [existing] = await db
    .select()
    .from(emailNotificationPolicies)
    .where(
      and(
        eq(emailNotificationPolicies.institutionId, target.institutionId),
        eq(emailNotificationPolicies.eventKey, parsed.data.eventKey),
      ),
    )
    .limit(1);

  if (!existing) {
    return NextResponse.json({ error: 'Notification policy not found' }, { status: 404 });
  }

  if (existing.isMandatory && (parsed.data.enabled === false || parsed.data.emailEnabled === false)) {
    return NextResponse.json(
      { error: `"${existing.label}" is a mandatory security notification and cannot be disabled.` },
      { status: 400 },
    );
  }

  const [updated] = await db
    .update(emailNotificationPolicies)
    .set({
      enabled: parsed.data.enabled ?? existing.enabled,
      emailEnabled: parsed.data.emailEnabled ?? existing.emailEnabled,
      inAppEnabled: parsed.data.inAppEnabled ?? existing.inAppEnabled,
      recipientRolesJson: parsed.data.recipientRolesJson ?? existing.recipientRolesJson,
      updatedAt: new Date(),
    })
    .where(eq(emailNotificationPolicies.id, existing.id))
    .returning();

  await recordAuditLog({
    institutionId: target.institutionId,
    actorUserId: auth.session.userId,
    action: 'email_policy.updated',
    targetType: 'email_policy',
    targetId: existing.id,
    ipAddress: getClientIp(req),
    metadata: {
      eventKey: existing.eventKey,
      enabled: updated!.enabled,
      emailEnabled: updated!.emailEnabled,
      inAppEnabled: updated!.inAppEnabled,
    },
  });

  return NextResponse.json({ policy: updated });
}
