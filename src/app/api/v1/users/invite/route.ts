import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { invitations, roles } from '@/server/db/schema';
import { requirePermission, resolveTargetInstitutionId } from '@/server/auth/rbac';
import { generateOpaqueToken, sha256Hex } from '@/server/auth/crypto';
import { sendMail } from '@/server/email/mailer';
import { recordAuditLog } from '@/server/audit/logger';
import { getClientIp } from '@/server/auth/session';

const inviteSchema = z.object({
  email: z.string().email(),
  roleId: z.string().uuid(),
  orgUnitId: z.string().uuid().optional(),
  institutionId: z.string().uuid().optional(),
});

export async function GET(req: NextRequest) {
  const requestedInst = req.nextUrl.searchParams.get('institutionId');
  const auth = await requirePermission(req, 'users.invite', {
    institutionId: requestedInst ?? undefined,
  });
  if (!auth.ok) return auth.response;

  const target = resolveTargetInstitutionId(auth.session, requestedInst);
  if (!target.ok) return target.response;

  const db = getDb();
  const list = await db
    .select({
      id: invitations.id,
      email: invitations.email,
      roleId: invitations.roleId,
      roleName: roles.name,
      expiresAt: invitations.expiresAt,
      acceptedAt: invitations.acceptedAt,
      createdAt: invitations.createdAt,
    })
    .from(invitations)
    .innerJoin(roles, eq(invitations.roleId, roles.id))
    .where(eq(invitations.institutionId, target.institutionId));

  return NextResponse.json({ invitations: list });
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const parsed = inviteSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid invitation payload' }, { status: 400 });
  }

  const auth = await requirePermission(req, 'users.invite', {
    institutionId: parsed.data.institutionId ?? undefined,
  });
  if (!auth.ok) return auth.response;

  const target = resolveTargetInstitutionId(auth.session, parsed.data.institutionId);
  if (!target.ok) return target.response;

  const rawToken = generateOpaqueToken(24);
  const db = getDb();
  const [roleRow] = await db
    .select({ id: roles.id, institutionId: roles.institutionId, tier: roles.tier })
    .from(roles)
    .where(eq(roles.id, parsed.data.roleId))
    .limit(1);
  if (!roleRow || roleRow.institutionId !== target.institutionId || roleRow.tier === 'platform') {
    return NextResponse.json({ error: 'Invalid role for this institution' }, { status: 400 });
  }

  const [inv] = await db
    .insert(invitations)
    .values({
      institutionId: target.institutionId,
      email: parsed.data.email.toLowerCase().trim(),
      roleId: parsed.data.roleId,
      orgUnitId: parsed.data.orgUnitId ?? null,
      tokenHash: sha256Hex(rawToken),
      invitedBy: auth.session.userId,
      expiresAt: new Date(Date.now() + 7 * 24 * 3600 * 1000),
    })
    .returning();

  const baseUrl = process.env.ACEDRA_APP_URL ?? 'http://localhost:3000';
  const inviteUrl = `${baseUrl}/invite/${rawToken}`;

  await sendMail({
    institutionId: target.institutionId,
    to: inv!.email,
    subject: 'You have been invited to Acedra',
    text: `Accept your invitation and create your account: ${inviteUrl}`,
  });

  await recordAuditLog({
    institutionId: target.institutionId,
    actorUserId: auth.session.userId,
    action: 'user.invited',
    targetType: 'invitation',
    targetId: inv!.id,
    ipAddress: getClientIp(req),
    metadata: { email: inv!.email },
  });

  return NextResponse.json({ invitation: inv, inviteUrl }, { status: 201 });
}
