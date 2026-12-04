import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { getDb } from '@/server/db';
import {
  roleAssignments,
  roles,
  userProfiles,
  users,
} from '@/server/db/schema';
import { requirePermission, resolveTargetInstitutionId } from '@/server/auth/rbac';
import { hashPassword } from '@/server/auth/password';
import { recordAuditLog } from '@/server/audit/logger';
import { getClientIp } from '@/server/auth/session';

export async function GET(req: NextRequest) {
  const requestedInst = req.nextUrl.searchParams.get('institutionId');
  const auth = await requirePermission(req, 'users.view', {
    institutionId: requestedInst ?? undefined,
  });
  if (!auth.ok) return auth.response;

  const target = resolveTargetInstitutionId(auth.session, requestedInst);
  if (!target.ok) return target.response;

  const db = getDb();
  const userRows = await db
    .select({
      id: users.id,
      institutionId: users.institutionId,
      email: users.email,
      displayName: users.displayName,
      firstName: users.firstName,
      lastName: users.lastName,
      status: users.status,
      emailVerified: users.emailVerified,
      lastLoginAt: users.lastLoginAt,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(and(eq(users.institutionId, target.institutionId), isNull(users.deletedAt)))
    .orderBy(desc(users.createdAt));

  const assignmentRows = await db
    .select({
      userId: roleAssignments.userId,
      roleId: roles.id,
      roleKey: roles.key,
      roleName: roles.name,
      scopeType: roleAssignments.scopeType,
      scopeId: roleAssignments.scopeId,
    })
    .from(roleAssignments)
    .innerJoin(roles, eq(roleAssignments.roleId, roles.id))
    .where(eq(roleAssignments.institutionId, target.institutionId));

  const rolesByUser = new Map<string, typeof assignmentRows>();
  for (const row of assignmentRows) {
    const arr = rolesByUser.get(row.userId) ?? [];
    arr.push(row);
    rolesByUser.set(row.userId, arr);
  }

  const limitParam = req.nextUrl.searchParams.get('limit');
  const offsetParam = req.nextUrl.searchParams.get('offset');
  const limit = limitParam ? Math.min(500, Math.max(1, Number(limitParam) || 50)) : userRows.length;
  const offset = offsetParam ? Math.max(0, Number(offsetParam) || 0) : 0;
  const pagedUsers = limitParam || offsetParam ? userRows.slice(offset, offset + limit) : userRows;

  return NextResponse.json({
    users: pagedUsers.map((u) => ({
      ...u,
      roles: rolesByUser.get(u.id) ?? [],
    })),
    pagination: {
      total: userRows.length,
      limit,
      offset,
      hasMore: offset + pagedUsers.length < userRows.length,
    },
  });
}

const createUserSchema = z.object({
  email: z.string().email(),
  displayName: z.string().min(2).max(100),
  firstName: z.string().max(60).optional(),
  lastName: z.string().max(60).optional(),
  password: z.string().min(8).max(128).optional(),
  roleId: z.string().uuid().optional(),
  roleKey: z.string().optional(),
  institutionId: z.string().uuid().optional(),
});

const bulkCsvSchema = z.object({
  csvText: z.string().min(5),
  defaultRoleKey: z.string().default('student'),
  institutionId: z.string().uuid().optional(),
});

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);

  // Support bulk CSV import via { csvText }
  if (body && typeof body.csvText === 'string') {
    const parsedCsv = bulkCsvSchema.safeParse(body);
    if (!parsedCsv.success) {
      return NextResponse.json({ error: 'Invalid CSV import payload' }, { status: 400 });
    }
    const auth = await requirePermission(req, 'users.import', {
      institutionId: parsedCsv.data.institutionId ?? undefined,
    });
    if (!auth.ok) return auth.response;

    const target = resolveTargetInstitutionId(auth.session, parsedCsv.data.institutionId);
    if (!target.ok) return target.response;

    const db = getDb();
    const lines = parsedCsv.data.csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length < 2) {
      return NextResponse.json({ error: 'CSV must include header row and at least one user row' }, { status: 400 });
    }

    const headers = lines[0]!.split(',').map((h) => h.trim().toLowerCase());
    const emailIdx = headers.indexOf('email');
    const nameIdx = headers.indexOf('display_name') !== -1 ? headers.indexOf('display_name') : headers.indexOf('name');
    const roleIdx = headers.indexOf('role');

    if (emailIdx === -1) {
      return NextResponse.json({ error: 'CSV header must include an "email" column' }, { status: 400 });
    }

    const instRoles = await db.select().from(roles).where(eq(roles.institutionId, target.institutionId));
    const roleByKey = new Map(instRoles.map((r) => [r.key, r.id]));

    let createdCount = 0;
    const errors: string[] = [];

    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i]!.split(',').map((c) => c.trim());
      const email = cols[emailIdx]?.toLowerCase();
      if (!email || !email.includes('@')) {
        errors.push(`Row ${i + 1}: invalid email`);
        continue;
      }
      const displayName = (nameIdx !== -1 ? cols[nameIdx] : '') || email.split('@')[0]!;
      const roleKey = (roleIdx !== -1 ? cols[roleIdx] : '') || parsedCsv.data.defaultRoleKey;

      const existing = await db
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.institutionId, target.institutionId), eq(users.email, email), isNull(users.deletedAt)))
        .limit(1);
      if (existing.length > 0) {
        errors.push(`Row ${i + 1}: ${email} already exists`);
        continue;
      }

      const tempPassHash = await hashPassword(`Acedra-${crypto.randomUUID().slice(0, 12)}`);
      const [created] = await db
        .insert(users)
        .values({
          institutionId: target.institutionId,
          email,
          passwordHash: tempPassHash,
          displayName,
          status: 'active',
        })
        .returning({ id: users.id });

      await db.insert(userProfiles).values({ userId: created!.id, institutionId: target.institutionId });
      const roleId = roleByKey.get(roleKey) ?? roleByKey.get('student');
      if (roleId) {
        await db.insert(roleAssignments).values({
          userId: created!.id,
          roleId,
          institutionId: target.institutionId,
          scopeType: 'institution',
          scopeId: target.institutionId,
          assignedBy: auth.session.userId,
        });
      }
      createdCount += 1;
    }

    await recordAuditLog({
      institutionId: target.institutionId,
      actorUserId: auth.session.userId,
      action: 'users.bulk_imported',
      targetType: 'user_batch',
      ipAddress: getClientIp(req),
      metadata: { createdCount, errorCount: errors.length },
    });

    return NextResponse.json({ createdCount, errors }, { status: 201 });
  }

  // Single user creation
  const parsed = createUserSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid user payload', details: parsed.error.flatten() }, { status: 400 });
  }

  const auth = await requirePermission(req, 'users.manage', {
    institutionId: parsed.data.institutionId ?? undefined,
  });
  if (!auth.ok) return auth.response;

  const target = resolveTargetInstitutionId(auth.session, parsed.data.institutionId);
  if (!target.ok) return target.response;

  const db = getDb();
  const email = parsed.data.email.toLowerCase().trim();
  const existing = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.institutionId, target.institutionId), eq(users.email, email), isNull(users.deletedAt)))
    .limit(1);

  if (existing.length > 0) {
    return NextResponse.json({ error: 'Email already exists in this institution' }, { status: 409 });
  }

  let resolvedRoleId: string | undefined;
  if (parsed.data.roleId) {
    const [r] = await db
      .select({ id: roles.id, institutionId: roles.institutionId, tier: roles.tier })
      .from(roles)
      .where(eq(roles.id, parsed.data.roleId))
      .limit(1);
    if (!r || r.institutionId !== target.institutionId || r.tier === 'platform') {
      return NextResponse.json({ error: 'Invalid roleId for target institution' }, { status: 400 });
    }
    resolvedRoleId = r.id;
  } else {
    const key = parsed.data.roleKey ?? 'student';
    const [r] = await db
      .select({ id: roles.id })
      .from(roles)
      .where(and(eq(roles.institutionId, target.institutionId), eq(roles.key, key)))
      .limit(1);
    resolvedRoleId = r?.id;
  }

  const passwordHash = await hashPassword(parsed.data.password ?? `Acedra-${crypto.randomUUID().slice(0, 12)}`);
  const [user] = await db
    .insert(users)
    .values({
      institutionId: target.institutionId,
      email,
      passwordHash,
      displayName: parsed.data.displayName.trim(),
      firstName: parsed.data.firstName?.trim() ?? null,
      lastName: parsed.data.lastName?.trim() ?? null,
      status: 'active',
    })
    .returning();

  await db.insert(userProfiles).values({ userId: user!.id, institutionId: target.institutionId });

  if (resolvedRoleId) {
    await db.insert(roleAssignments).values({
      userId: user!.id,
      roleId: resolvedRoleId,
      institutionId: target.institutionId,
      scopeType: 'institution',
      scopeId: target.institutionId,
      assignedBy: auth.session.userId,
    });
  }

  await recordAuditLog({
    institutionId: target.institutionId,
    actorUserId: auth.session.userId,
    action: 'user.created',
    targetType: 'user',
    targetId: user!.id,
    ipAddress: getClientIp(req),
  });

  const { passwordHash: _omittedPasswordHash, ...safeUser } = user!;
  void _omittedPasswordHash;
  return NextResponse.json({ user: safeUser }, { status: 201 });
}
