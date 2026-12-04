import { NextResponse, type NextRequest } from 'next/server';
import { eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { ensureMigrated } from '@/server/db/migrate';
import { roleAssignments, rolePermissions, roles } from '@/server/db/schema';
import { getRequestSession, verifyCsrf, type SessionContext } from './session';
import { getPersistedInstallationState } from './tenancy';
import { cacheGet, cacheInvalidatePrefix, cacheSet } from '@/server/cache';
import type { PortalId } from '@/config/navigation';

export interface PermissionScope {
  institutionId?: string | null;
  orgUnitId?: string | null;
  courseId?: string | null;
}

export interface EffectiveRoleSummary {
  assignmentId: string;
  roleId: string;
  roleKey: string;
  roleName: string;
  tier: string;
  scopeType: string;
  scopeId: string;
  institutionId: string | null;
}

export function invalidateRbacCache(userId?: string): void {
  if (userId) cacheInvalidatePrefix(`rbac:${userId}`);
  else cacheInvalidatePrefix('rbac:');
}

/**
 * Batch-resolves role permissions including inheritance chains without N+1 queries.
 */
async function resolveRolePermissionMap(roleIds: string[]): Promise<Map<string, string[]>> {
  const result = new Map<string, string[]>();
  if (roleIds.length === 0) return result;

  const db = getDb();
  const [allRoles, allRolePerms] = await Promise.all([
    db.select({ id: roles.id, inheritsFromId: roles.inheritsFromId }).from(roles),
    db.select({ roleId: rolePermissions.roleId, permissionKey: rolePermissions.permissionKey }).from(rolePermissions),
  ]);

  const parentMap = new Map(allRoles.map((r) => [r.id, r.inheritsFromId]));
  const directPerms = new Map<string, string[]>();
  for (const rp of allRolePerms) {
    const arr = directPerms.get(rp.roleId) ?? [];
    arr.push(rp.permissionKey);
    directPerms.set(rp.roleId, arr);
  }

  for (const roleId of roleIds) {
    const keys = new Set<string>();
    const visited = new Set<string>();
    let cursor: string | null | undefined = roleId;
    while (cursor && !visited.has(cursor)) {
      visited.add(cursor);
      for (const pk of directPerms.get(cursor) ?? []) {
        keys.add(pk);
      }
      cursor = parentMap.get(cursor);
    }
    result.set(roleId, Array.from(keys));
  }

  return result;
}

export async function getRoleInheritedPermissionKeys(
  roleId: string,
): Promise<string[]> {
  const map = await resolveRolePermissionMap([roleId]);
  return map.get(roleId) ?? [];
}

export async function getUserEffectiveRoles(userId: string): Promise<EffectiveRoleSummary[]> {
  await ensureMigrated();
  const cacheKey = `rbac:${userId}:roles`;
  const cached = cacheGet<EffectiveRoleSummary[]>(cacheKey);
  if (cached) return cached;

  const db = getDb();
  const rows = await db
    .select({
      assignmentId: roleAssignments.id,
      roleId: roles.id,
      roleKey: roles.key,
      roleName: roles.name,
      tier: roles.tier,
      scopeType: roleAssignments.scopeType,
      scopeId: roleAssignments.scopeId,
      institutionId: roleAssignments.institutionId,
    })
    .from(roleAssignments)
    .innerJoin(roles, eq(roleAssignments.roleId, roles.id))
    .where(eq(roleAssignments.userId, userId));

  cacheSet(cacheKey, rows, 10_000);
  return rows;
}

export async function getUserPermissions(
  userId: string,
  targetScope?: PermissionScope,
): Promise<string[]> {
  const assignments = await getUserEffectiveRoles(userId);
  if (assignments.length === 0) return [];

  const matchingAssignments = assignments.filter((a) => {
    if (a.scopeType === 'platform') return true;
    if (targetScope?.institutionId && a.institutionId && a.institutionId !== targetScope.institutionId) {
      return false;
    }
    if (a.scopeType === 'institution') return true;
    if (a.scopeType === 'org_unit') {
      return Boolean(targetScope?.orgUnitId && a.scopeId === targetScope.orgUnitId);
    }
    if (a.scopeType === 'course') {
      return Boolean(targetScope?.courseId && a.scopeId === targetScope.courseId);
    }
    return false;
  });

  const permMap = await resolveRolePermissionMap(matchingAssignments.map((a) => a.roleId));
  const allKeys = new Set<string>();
  for (const assignment of matchingAssignments) {
    if (
      assignment.roleKey === 'platform_super_admin' &&
      assignment.tier === 'platform' &&
      assignment.scopeType === 'platform' &&
      assignment.institutionId === null
    ) {
      allKeys.add('*');
    }
    for (const k of permMap.get(assignment.roleId) ?? []) {
      allKeys.add(k);
    }
  }
  return Array.from(allKeys);
}

export async function hasPermission(
  session: SessionContext,
  permissionKey: string,
  targetScope?: PermissionScope,
): Promise<boolean> {
  if (
    targetScope?.institutionId &&
    !session.isPlatformUser &&
    session.institutionId !== targetScope.institutionId
  ) {
    return false;
  }

  const perms = await getUserPermissions(session.userId, targetScope);
  if (perms.includes('*')) return true;
  return perms.includes(permissionKey);
}

export async function resolveAvailablePortals(session: SessionContext): Promise<PortalId[]> {
  const [effectiveRoles, perms, installState] = await Promise.all([
    getUserEffectiveRoles(session.userId),
    getUserPermissions(session.userId, { institutionId: session.institutionId }),
    getPersistedInstallationState(),
  ]);

  const permSet = new Set(perms);
  const portals = new Set<PortalId>();

  if (
    installState.deploymentMode === 'multi' &&
    (session.isPlatformUser || effectiveRoles.some((r) => r.tier === 'platform'))
  ) {
    portals.add('platform');
  }
  if (
    permSet.has('*') ||
    effectiveRoles.some((r) => r.tier === 'institution') ||
    permSet.has('users.view') ||
    permSet.has('settings.view') ||
    permSet.has('branding.manage')
  ) {
    portals.add('admin');
  }
  if (
    permSet.has('*') ||
    effectiveRoles.some((r) => r.tier === 'teaching') ||
    permSet.has('courses.create') ||
    permSet.has('assignments.grade')
  ) {
    portals.add('teach');
  }
  if (
    effectiveRoles.some((r) => r.tier === 'learning') ||
    permSet.has('enrollments.self') ||
    permSet.has('grades.view_own') ||
    portals.size === 0
  ) {
    portals.add('learn');
  }

  return Array.from(portals);
}

export interface AuthGuardSuccess {
  ok: true;
  session: SessionContext;
  institutionId: string | null;
}

export interface AuthGuardFailure {
  ok: false;
  response: NextResponse;
}

export async function requireAuth(req: NextRequest): Promise<AuthGuardSuccess | AuthGuardFailure> {
  if (!verifyCsrf(req)) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Invalid request origin (CSRF check failed)' }, { status: 403 }),
    };
  }
  const session = await getRequestSession(req);
  if (!session) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Authentication required' }, { status: 401 }),
    };
  }
  return { ok: true, session, institutionId: session.institutionId };
}

export async function requirePermission(
  req: NextRequest,
  permissionKey: string,
  targetScope?: PermissionScope,
): Promise<AuthGuardSuccess | AuthGuardFailure> {
  const auth = await requireAuth(req);
  if (!auth.ok) return auth;

  const effectiveInstitutionId =
    targetScope?.institutionId !== undefined ? targetScope.institutionId : auth.session.institutionId;

  if (
    effectiveInstitutionId &&
    !auth.session.isPlatformUser &&
    auth.session.institutionId !== effectiveInstitutionId
  ) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Cross-institution access denied' }, { status: 403 }),
    };
  }

  const allowed = await hasPermission(auth.session, permissionKey, {
    ...targetScope,
    institutionId: effectiveInstitutionId,
  });

  if (!allowed) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: `Missing required permission: ${permissionKey}` },
        { status: 403 },
      ),
    };
  }

  return { ok: true, session: auth.session, institutionId: effectiveInstitutionId };
}

export function resolveTargetInstitutionId(
  session: SessionContext,
  requestedInstitutionId?: string | null,
): { ok: true; institutionId: string } | { ok: false; response: NextResponse } {
  if (!session.isPlatformUser) {
    if (!session.institutionId) {
      return {
        ok: false,
        response: NextResponse.json({ error: 'No institution context associated with user' }, { status: 403 }),
      };
    }
    if (requestedInstitutionId && requestedInstitutionId !== session.institutionId) {
      return {
        ok: false,
        response: NextResponse.json({ error: 'Cross-institution access denied' }, { status: 403 }),
      };
    }
    return { ok: true, institutionId: session.institutionId };
  }

  const resolved = requestedInstitutionId ?? session.institutionId;
  if (!resolved) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Institution ID is required' }, { status: 400 }),
    };
  }
  return { ok: true, institutionId: resolved };
}
