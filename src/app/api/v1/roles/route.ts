import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { and, eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { permissions, rolePermissions, roles } from '@/server/db/schema';
import { requirePermission, resolveTargetInstitutionId } from '@/server/auth/rbac';
import { recordAuditLog } from '@/server/audit/logger';
import { getClientIp } from '@/server/auth/session';

export async function GET(req: NextRequest) {
  const requestedInst = req.nextUrl.searchParams.get('institutionId');
  const auth = await requirePermission(req, 'roles.view', {
    institutionId: requestedInst ?? undefined,
  });
  if (!auth.ok) return auth.response;

  const target = resolveTargetInstitutionId(auth.session, requestedInst);
  if (!target.ok) return target.response;

  const db = getDb();
  const [instRoles, allPerms, allRolePerms] = await Promise.all([
    db.select().from(roles).where(eq(roles.institutionId, target.institutionId)),
    db.select().from(permissions),
    db
      .select({ roleId: rolePermissions.roleId, permissionKey: rolePermissions.permissionKey })
      .from(rolePermissions)
      .innerJoin(roles, eq(rolePermissions.roleId, roles.id))
      .where(eq(roles.institutionId, target.institutionId)),
  ]);

  const permsByRole = new Map<string, string[]>();
  for (const rp of allRolePerms) {
    const arr = permsByRole.get(rp.roleId) ?? [];
    arr.push(rp.permissionKey);
    permsByRole.set(rp.roleId, arr);
  }

  return NextResponse.json({
    roles: instRoles.map((r) => ({
      ...r,
      permissions: permsByRole.get(r.id) ?? [],
    })),
    permissionCatalog: allPerms.filter((p) => !p.key.startsWith('platform.')),
  });
}

const createRoleSchema = z.object({
  institutionId: z.string().uuid().optional(),
  key: z.string().min(2).max(60).regex(/^[a-z0-9_]+$/),
  name: z.string().min(2).max(80),
  description: z.string().max(300).optional(),
  tier: z.enum(['institution', 'teaching', 'learning']).default('institution'),
  scopeLevel: z.enum(['institution', 'org_unit', 'course']).default('institution'),
  inheritsFromId: z.string().uuid().nullable().optional(),
  duplicateFromRoleId: z.string().uuid().optional(),
  permissions: z.array(z.string()).default([]),
});

const RESERVED_PLATFORM_ROLE_KEYS = new Set([
  'platform_super_admin',
  'platform_admin',
  'platform_support_operator',
]);

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const parsed = createRoleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid role payload', details: parsed.error.flatten() }, { status: 400 });
  }

  if (RESERVED_PLATFORM_ROLE_KEYS.has(parsed.data.key)) {
    return NextResponse.json({ error: 'Reserved platform role key cannot be used for institution roles' }, { status: 400 });
  }

  const auth = await requirePermission(req, 'roles.manage', {
    institutionId: parsed.data.institutionId ?? undefined,
  });
  if (!auth.ok) return auth.response;

  const target = resolveTargetInstitutionId(auth.session, parsed.data.institutionId);
  if (!target.ok) return target.response;

  const db = getDb();
  const existing = await db
    .select({ id: roles.id })
    .from(roles)
    .where(and(eq(roles.institutionId, target.institutionId), eq(roles.key, parsed.data.key)))
    .limit(1);

  if (existing.length > 0) {
    return NextResponse.json({ error: 'Role key already exists in this institution' }, { status: 409 });
  }

  if (parsed.data.inheritsFromId) {
    const [parentRole] = await db
      .select({ id: roles.id, institutionId: roles.institutionId, tier: roles.tier })
      .from(roles)
      .where(eq(roles.id, parsed.data.inheritsFromId))
      .limit(1);
    if (!parentRole || parentRole.institutionId !== target.institutionId || parentRole.tier === 'platform') {
      return NextResponse.json({ error: 'Parent role must belong to the same institution' }, { status: 400 });
    }
  }

  let permList = parsed.data.permissions.filter((p) => !p.startsWith('platform.'));
  if (parsed.data.duplicateFromRoleId) {
    const srcPerms = await db
      .select({ permissionKey: rolePermissions.permissionKey })
      .from(rolePermissions)
      .innerJoin(roles, eq(rolePermissions.roleId, roles.id))
      .where(
        and(
          eq(rolePermissions.roleId, parsed.data.duplicateFromRoleId),
          eq(roles.institutionId, target.institutionId),
        ),
      );
    permList = srcPerms.map((p) => p.permissionKey);
  }

  const [created] = await db
    .insert(roles)
    .values({
      institutionId: target.institutionId,
      key: parsed.data.key,
      name: parsed.data.name.trim(),
      description: parsed.data.description?.trim() ?? null,
      tier: parsed.data.tier,
      scopeLevel: parsed.data.scopeLevel,
      inheritsFromId: parsed.data.inheritsFromId ?? null,
      isSystemDefault: false,
    })
    .returning();

  for (const pk of permList) {
    await db
      .insert(rolePermissions)
      .values({ roleId: created!.id, permissionKey: pk })
      .onConflictDoNothing();
  }

  await recordAuditLog({
    institutionId: target.institutionId,
    actorUserId: auth.session.userId,
    action: 'role.created',
    targetType: 'role',
    targetId: created!.id,
    ipAddress: getClientIp(req),
    metadata: { key: created!.key, permissionsCount: permList.length },
  });

  return NextResponse.json({ role: { ...created, permissions: permList } }, { status: 201 });
}
