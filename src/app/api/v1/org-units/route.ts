import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { and, asc, eq, isNull } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { orgLevelDefinitions, orgUnitAdmins, orgUnits, users } from '@/server/db/schema';
import { requirePermission, resolveTargetInstitutionId } from '@/server/auth/rbac';
import { recordAuditLog } from '@/server/audit/logger';

export async function GET(req: NextRequest) {
  const requestedInst = req.nextUrl.searchParams.get('institutionId');
  const auth = await requirePermission(req, 'org.view', {
    institutionId: requestedInst ?? undefined,
  });
  if (!auth.ok) return auth.response;

  const target = resolveTargetInstitutionId(auth.session, requestedInst);
  if (!target.ok) return target.response;

  const db = getDb();
  const [units, levels, admins] = await Promise.all([
    db
      .select()
      .from(orgUnits)
      .where(and(eq(orgUnits.institutionId, target.institutionId), isNull(orgUnits.deletedAt)))
      .orderBy(asc(orgUnits.name)),
    db
      .select()
      .from(orgLevelDefinitions)
      .where(eq(orgLevelDefinitions.institutionId, target.institutionId))
      .orderBy(asc(orgLevelDefinitions.depthOrder)),
    db
      .select({
        orgUnitId: orgUnitAdmins.orgUnitId,
        userId: orgUnitAdmins.userId,
        displayName: users.displayName,
        email: users.email,
      })
      .from(orgUnitAdmins)
      .innerJoin(users, eq(orgUnitAdmins.userId, users.id))
      .where(eq(orgUnitAdmins.institutionId, target.institutionId)),
  ]);

  return NextResponse.json({ units, levels, admins });
}

const createUnitSchema = z.object({
  institutionId: z.string().uuid().optional(),
  levelId: z.string().uuid(),
  parentId: z.string().uuid().nullable().optional(),
  code: z.string().min(1).max(40),
  name: z.string().min(2).max(120),
  description: z.string().max(500).optional(),
  visibility: z.enum(['public', 'internal', 'private']).default('internal'),
});

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const parsed = createUnitSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid organizational unit payload' }, { status: 400 });
  }

  const auth = await requirePermission(req, 'org.manage', {
    institutionId: parsed.data.institutionId ?? undefined,
  });
  if (!auth.ok) return auth.response;

  const target = resolveTargetInstitutionId(auth.session, parsed.data.institutionId);
  if (!target.ok) return target.response;

  const db = getDb();
  // Ensure level belongs to same institution
  const [lvl] = await db
    .select()
    .from(orgLevelDefinitions)
    .where(and(eq(orgLevelDefinitions.id, parsed.data.levelId), eq(orgLevelDefinitions.institutionId, target.institutionId)))
    .limit(1);

  if (!lvl) {
    return NextResponse.json({ error: 'Hierarchy level not found in this institution' }, { status: 404 });
  }

  const [created] = await db
    .insert(orgUnits)
    .values({
      institutionId: target.institutionId,
      levelId: parsed.data.levelId,
      parentId: parsed.data.parentId ?? null,
      code: parsed.data.code.trim().toUpperCase(),
      name: parsed.data.name.trim(),
      description: parsed.data.description?.trim() ?? null,
      visibility: parsed.data.visibility,
    })
    .returning();

  await recordAuditLog({
    institutionId: target.institutionId,
    actorUserId: auth.session.userId,
    action: 'org_unit.created',
    targetType: 'org_unit',
    targetId: created!.id,
  });

  return NextResponse.json({ unit: created }, { status: 201 });
}

const assignAdminSchema = z.object({
  institutionId: z.string().uuid().optional(),
  orgUnitId: z.string().uuid(),
  userId: z.string().uuid(),
});

export async function PUT(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const parsed = assignAdminSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid unit admin payload' }, { status: 400 });
  }

  const auth = await requirePermission(req, 'org.admins.assign', {
    institutionId: parsed.data.institutionId ?? undefined,
    orgUnitId: parsed.data.orgUnitId,
  });
  if (!auth.ok) return auth.response;

  const target = resolveTargetInstitutionId(auth.session, parsed.data.institutionId);
  if (!target.ok) return target.response;

  const db = getDb();
  const [unit] = await db
    .select({ id: orgUnits.id })
    .from(orgUnits)
    .where(and(eq(orgUnits.id, parsed.data.orgUnitId), eq(orgUnits.institutionId, target.institutionId)))
    .limit(1);
  if (!unit) {
    return NextResponse.json({ error: 'Organizational unit not found' }, { status: 404 });
  }

  await db
    .insert(orgUnitAdmins)
    .values({
      institutionId: target.institutionId,
      orgUnitId: parsed.data.orgUnitId,
      userId: parsed.data.userId,
    })
    .onConflictDoNothing();

  return NextResponse.json({ ok: true });
}
