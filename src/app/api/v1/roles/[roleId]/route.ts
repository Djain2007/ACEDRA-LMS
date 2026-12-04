import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { rolePermissions, roles } from '@/server/db/schema';
import { invalidateRbacCache, requirePermission } from '@/server/auth/rbac';
import { recordAuditLog } from '@/server/audit/logger';
import { getClientIp } from '@/server/auth/session';

const updateRoleSchema = z.object({
  name: z.string().min(2).max(80).optional(),
  description: z.string().max(300).nullable().optional(),
  inheritsFromId: z.string().uuid().nullable().optional(),
  permissions: z.array(z.string()).optional(),
});

async function createsInheritanceCycle(roleId: string, parentId: string | null): Promise<boolean> {
  if (!parentId) return false;
  if (parentId === roleId) return true;
  const db = getDb();
  let cursor: string | null = parentId;
  const seen = new Set<string>([roleId]);
  while (cursor) {
    if (seen.has(cursor)) return true;
    seen.add(cursor);
    const [row] = await db.select({ inheritsFromId: roles.inheritsFromId }).from(roles).where(eq(roles.id, cursor)).limit(1);
    cursor = row?.inheritsFromId ?? null;
  }
  return false;
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ roleId: string }> },
) {
  const { roleId } = await context.params;
  const db = getDb();
  const [role] = await db.select().from(roles).where(eq(roles.id, roleId)).limit(1);
  if (!role) {
    return NextResponse.json({ error: 'Role not found' }, { status: 404 });
  }

  const auth = await requirePermission(req, 'roles.manage', {
    institutionId: role.institutionId,
  });
  if (!auth.ok) return auth.response;

  const body = await req.json().catch(() => null);
  const parsed = updateRoleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid role update payload' }, { status: 400 });
  }

  if (parsed.data.inheritsFromId !== undefined) {
    if (parsed.data.inheritsFromId) {
      const [parentRole] = await db
        .select({ id: roles.id, institutionId: roles.institutionId, tier: roles.tier })
        .from(roles)
        .where(eq(roles.id, parsed.data.inheritsFromId))
        .limit(1);
      if (!parentRole || parentRole.institutionId !== role.institutionId || parentRole.tier === 'platform') {
        return NextResponse.json({ error: 'Parent role must belong to the same institution' }, { status: 400 });
      }
    }
    if (await createsInheritanceCycle(roleId, parsed.data.inheritsFromId)) {
      return NextResponse.json({ error: 'Role inheritance cannot form a cycle' }, { status: 400 });
    }
  }

  await db
    .update(roles)
    .set({
      ...(parsed.data.name ? { name: parsed.data.name.trim() } : {}),
      ...(parsed.data.description !== undefined ? { description: parsed.data.description } : {}),
      ...(parsed.data.inheritsFromId !== undefined ? { inheritsFromId: parsed.data.inheritsFromId } : {}),
      updatedAt: new Date(),
    })
    .where(eq(roles.id, roleId));

  if (parsed.data.permissions) {
    await db.delete(rolePermissions).where(eq(rolePermissions.roleId, roleId));
    for (const pk of parsed.data.permissions.filter((p) => !p.startsWith('platform.'))) {
      await db.insert(rolePermissions).values({ roleId, permissionKey: pk }).onConflictDoNothing();
    }
  }

  invalidateRbacCache();

  await recordAuditLog({
    institutionId: role.institutionId,
    actorUserId: auth.session.userId,
    action: 'role.updated',
    targetType: 'role',
    targetId: roleId,
    ipAddress: getClientIp(req),
  });

  return NextResponse.json({ ok: true });
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ roleId: string }> },
) {
  const { roleId } = await context.params;
  const db = getDb();
  const [role] = await db.select().from(roles).where(eq(roles.id, roleId)).limit(1);
  if (!role) {
    return NextResponse.json({ error: 'Role not found' }, { status: 404 });
  }

  const auth = await requirePermission(req, 'roles.manage', {
    institutionId: role.institutionId,
  });
  if (!auth.ok) return auth.response;

  if (role.isSystemDefault) {
    return NextResponse.json({ error: 'System default role templates cannot be deleted' }, { status: 400 });
  }

  await db.delete(roles).where(eq(roles.id, roleId));
  invalidateRbacCache();
  await recordAuditLog({
    institutionId: role.institutionId,
    actorUserId: auth.session.userId,
    action: 'role.deleted',
    targetType: 'role',
    targetId: roleId,
    ipAddress: getClientIp(req),
  });

  return NextResponse.json({ ok: true });
}
