import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { ensureMigrated } from '@/server/db/migrate';
import {
  institutions,
  invitations,
  roleAssignments,
  roles,
  userProfiles,
  users,
} from '@/server/db/schema';
import { sha256Hex } from '@/server/auth/crypto';
import { hashPassword } from '@/server/auth/password';
import { buildSessionCookieOptions, createSession, getClientIp, verifyCsrf } from '@/server/auth/session';
import { recordAuditLog } from '@/server/audit/logger';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ token: string }> },
) {
  const { token } = await context.params;
  await ensureMigrated();
  const db = getDb();
  const [row] = await db
    .select({
      id: invitations.id,
      email: invitations.email,
      expiresAt: invitations.expiresAt,
      institutionName: institutions.name,
      roleName: roles.name,
    })
    .from(invitations)
    .innerJoin(institutions, eq(invitations.institutionId, institutions.id))
    .innerJoin(roles, eq(invitations.roleId, roles.id))
    .where(
      and(
        eq(invitations.tokenHash, sha256Hex(token)),
        isNull(invitations.acceptedAt),
        gt(invitations.expiresAt, new Date()),
      ),
    )
    .limit(1);

  if (!row) {
    return NextResponse.json({ error: 'Invitation is invalid or expired' }, { status: 404 });
  }
  return NextResponse.json({ invitation: row });
}

const acceptSchema = z.object({
  displayName: z.string().min(2).max(100),
  password: z.string().min(8).max(128),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ token: string }> },
) {
  if (!verifyCsrf(req)) {
    return NextResponse.json({ error: 'Invalid origin' }, { status: 403 });
  }

  const { token } = await context.params;
  await ensureMigrated();
  const body = await req.json().catch(() => null);
  const parsed = acceptSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Display name and password (8+ chars) required' }, { status: 400 });
  }

  const db = getDb();
  const [inv] = await db
    .select()
    .from(invitations)
    .where(
      and(
        eq(invitations.tokenHash, sha256Hex(token)),
        isNull(invitations.acceptedAt),
        gt(invitations.expiresAt, new Date()),
      ),
    )
    .limit(1);

  if (!inv) {
    return NextResponse.json({ error: 'Invitation is invalid or expired' }, { status: 404 });
  }

  const passwordHash = await hashPassword(parsed.data.password);
  const [user] = await db
    .insert(users)
    .values({
      institutionId: inv.institutionId,
      email: inv.email.toLowerCase(),
      passwordHash,
      displayName: parsed.data.displayName.trim(),
      emailVerified: true,
      status: 'active',
    })
    .returning();

  await db.insert(userProfiles).values({
    userId: user!.id,
    institutionId: inv.institutionId,
  });

  await db.insert(roleAssignments).values({
    userId: user!.id,
    roleId: inv.roleId,
    institutionId: inv.institutionId,
    scopeType: inv.orgUnitId ? 'org_unit' : 'institution',
    scopeId: inv.orgUnitId ?? inv.institutionId,
    assignedBy: inv.invitedBy ?? user!.id,
  });

  await db.update(invitations).set({ acceptedAt: new Date() }).where(eq(invitations.id, inv.id));

  await recordAuditLog({
    institutionId: inv.institutionId,
    actorUserId: user!.id,
    action: 'user.invitation_accepted',
    targetType: 'user',
    targetId: user!.id,
    ipAddress: getClientIp(req),
  });

  const session = await createSession({
    userId: user!.id,
    institutionId: inv.institutionId,
    userAgent: req.headers.get('user-agent'),
    ipAddress: getClientIp(req),
  });

  const res = NextResponse.json({ ok: true, userId: user!.id });
  const cookieOpts = buildSessionCookieOptions(session.expiresAt);
  res.cookies.set(cookieOpts.name, session.token, cookieOpts);
  return res;
}
