import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import { getDb } from '@/server/db';
import {
  auditLogs,
  enrollments,
  grades,
  roleAssignments,
  roles,
  userProfiles,
  users,
} from '@/server/db/schema';
import { invalidateRbacCache, requirePermission } from '@/server/auth/rbac';
import { revokeAllUserSessions, getClientIp } from '@/server/auth/session';
import { recordAuditLog } from '@/server/audit/logger';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ userId: string }> },
) {
  const { userId } = await context.params;
  const db = getDb();
  const [targetUser] = await db
    .select()
    .from(users)
    .where(and(eq(users.id, userId), isNull(users.deletedAt)))
    .limit(1);

  if (!targetUser) {
    return NextResponse.json({ error: 'User not found' }, { status: 404 });
  }

  const auth = await requirePermission(req, 'users.view', {
    institutionId: targetUser.institutionId,
  });
  if (!auth.ok) return auth.response;

  const [profile] = await db.select().from(userProfiles).where(eq(userProfiles.userId, userId)).limit(1);
  const userRoles = await db
    .select({
      assignmentId: roleAssignments.id,
      roleId: roles.id,
      roleKey: roles.key,
      roleName: roles.name,
      scopeType: roleAssignments.scopeType,
      scopeId: roleAssignments.scopeId,
    })
    .from(roleAssignments)
    .innerJoin(roles, eq(roleAssignments.roleId, roles.id))
    .where(eq(roleAssignments.userId, userId));

  const userEnrollments = await db.select().from(enrollments).where(eq(enrollments.userId, userId));
  const recentAudit = await db.select().from(auditLogs).where(eq(auditLogs.actorUserId, userId)).limit(25);

  const exportRequested = req.nextUrl.searchParams.get('export') === 'json';
  if (exportRequested) {
    const userGrades = await db.select().from(grades).where(eq(grades.userId, userId));
    return NextResponse.json({
      exportedAt: new Date().toISOString(),
      user: {
        id: targetUser.id,
        email: targetUser.email,
        displayName: targetUser.displayName,
        status: targetUser.status,
      },
      profile: profile ?? null,
      roles: userRoles,
      enrollments: userEnrollments,
      grades: userGrades,
    });
  }

  return NextResponse.json({
    user: {
      id: targetUser.id,
      institutionId: targetUser.institutionId,
      email: targetUser.email,
      displayName: targetUser.displayName,
      firstName: targetUser.firstName,
      lastName: targetUser.lastName,
      status: targetUser.status,
      emailVerified: targetUser.emailVerified,
      lastLoginAt: targetUser.lastLoginAt,
      createdAt: targetUser.createdAt,
    },
    profile: profile ?? null,
    roles: userRoles,
    enrollments: userEnrollments,
    activityHistory: recentAudit,
  });
}

const patchSchema = z.object({
  displayName: z.string().min(2).max(100).optional(),
  status: z.enum(['active', 'suspended', 'pending']).optional(),
  roleIds: z.array(z.string().uuid()).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ userId: string }> },
) {
  const { userId } = await context.params;
  const db = getDb();
  const [targetUser] = await db
    .select()
    .from(users)
    .where(and(eq(users.id, userId), isNull(users.deletedAt)))
    .limit(1);

  if (!targetUser) {
    return NextResponse.json({ error: 'User not found' }, { status: 404 });
  }

  const body = await req.json().catch(() => null);
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid update payload' }, { status: 400 });
  }

  const requiredPerms: string[] = [];
  if (parsed.data.status) requiredPerms.push('users.suspend');
  if (parsed.data.roleIds) requiredPerms.push('roles.assign');
  if (parsed.data.displayName || requiredPerms.length === 0) requiredPerms.push('users.manage');

  let auth = await requirePermission(req, requiredPerms[0]!, {
    institutionId: targetUser.institutionId,
  });
  if (!auth.ok) return auth.response;

  for (const extraPerm of requiredPerms.slice(1)) {
    const extraCheck = await requirePermission(req, extraPerm, {
      institutionId: targetUser.institutionId,
    });
    if (!extraCheck.ok) return extraCheck.response;
    auth = extraCheck;
  }

  if (parsed.data.roleIds && parsed.data.roleIds.length > 0) {
    if (!targetUser.institutionId) {
      return NextResponse.json({ error: 'Target user has no institution scope' }, { status: 400 });
    }
    const validRoles = await db
      .select({ id: roles.id, institutionId: roles.institutionId, tier: roles.tier })
      .from(roles)
      .where(inArray(roles.id, parsed.data.roleIds));
    const validSet = new Set(
      validRoles
        .filter((r) => r.institutionId === targetUser.institutionId && r.tier !== 'platform')
        .map((r) => r.id),
    );
    if (parsed.data.roleIds.some((id) => !validSet.has(id))) {
      return NextResponse.json({ error: 'All assigned roles must belong to the target institution' }, { status: 400 });
    }
  }

  if (parsed.data.displayName || parsed.data.status) {
    await db
      .update(users)
      .set({
        ...(parsed.data.displayName ? { displayName: parsed.data.displayName.trim() } : {}),
        ...(parsed.data.status ? { status: parsed.data.status } : {}),
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId));

    if (parsed.data.status === 'suspended') {
      await revokeAllUserSessions(userId);
    }
  }

  if (parsed.data.roleIds && targetUser.institutionId) {
    await db
      .delete(roleAssignments)
      .where(
        and(
          eq(roleAssignments.userId, userId),
          eq(roleAssignments.institutionId, targetUser.institutionId),
          eq(roleAssignments.scopeType, 'institution'),
        ),
      );

    for (const rId of parsed.data.roleIds) {
      await db.insert(roleAssignments).values({
        userId,
        roleId: rId,
        institutionId: targetUser.institutionId,
        scopeType: 'institution',
        scopeId: targetUser.institutionId,
        assignedBy: auth.session.userId,
      });
    }
    invalidateRbacCache(userId);
  }

  await recordAuditLog({
    institutionId: targetUser.institutionId,
    actorUserId: auth.session.userId,
    action: 'user.updated',
    targetType: 'user',
    targetId: userId,
    ipAddress: getClientIp(req),
    metadata: parsed.data,
  });

  return NextResponse.json({ ok: true });
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ userId: string }> },
) {
  const { userId } = await context.params;
  const db = getDb();
  const [targetUser] = await db
    .select()
    .from(users)
    .where(and(eq(users.id, userId), isNull(users.deletedAt)))
    .limit(1);

  if (!targetUser) {
    return NextResponse.json({ error: 'User not found' }, { status: 404 });
  }

  const auth = await requirePermission(req, 'users.delete', {
    institutionId: targetUser.institutionId,
  });
  if (!auth.ok) return auth.response;

  await db.update(users).set({ deletedAt: new Date(), status: 'suspended' }).where(eq(users.id, userId));
  await revokeAllUserSessions(userId);

  await recordAuditLog({
    institutionId: targetUser.institutionId,
    actorUserId: auth.session.userId,
    action: 'user.deleted',
    targetType: 'user',
    targetId: userId,
    ipAddress: getClientIp(req),
  });

  return NextResponse.json({ ok: true });
}
