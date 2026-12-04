import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { and, asc, eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { orgLevelDefinitions } from '@/server/db/schema';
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
  const levels = await db
    .select()
    .from(orgLevelDefinitions)
    .where(eq(orgLevelDefinitions.institutionId, target.institutionId))
    .orderBy(asc(orgLevelDefinitions.depthOrder));

  return NextResponse.json({ levels });
}

const createLevelSchema = z.object({
  institutionId: z.string().uuid().optional(),
  key: z.string().min(2).max(40).regex(/^[a-z0-9_]+$/),
  singularLabel: z.string().min(2).max(60),
  pluralLabel: z.string().min(2).max(60),
  depthOrder: z.number().int().min(1).max(20),
  canHoldCourses: z.boolean().default(false),
});

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const parsed = createLevelSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid hierarchy level payload' }, { status: 400 });
  }

  const auth = await requirePermission(req, 'org.manage', {
    institutionId: parsed.data.institutionId ?? undefined,
  });
  if (!auth.ok) return auth.response;

  const target = resolveTargetInstitutionId(auth.session, parsed.data.institutionId);
  if (!target.ok) return target.response;

  const db = getDb();
  const existing = await db
    .select({ id: orgLevelDefinitions.id })
    .from(orgLevelDefinitions)
    .where(
      and(
        eq(orgLevelDefinitions.institutionId, target.institutionId),
        eq(orgLevelDefinitions.key, parsed.data.key),
      ),
    )
    .limit(1);

  if (existing.length > 0) {
    return NextResponse.json({ error: 'Hierarchy level key already exists' }, { status: 409 });
  }

  const [created] = await db
    .insert(orgLevelDefinitions)
    .values({
      institutionId: target.institutionId,
      key: parsed.data.key,
      singularLabel: parsed.data.singularLabel.trim(),
      pluralLabel: parsed.data.pluralLabel.trim(),
      depthOrder: parsed.data.depthOrder,
      canHoldCourses: parsed.data.canHoldCourses,
    })
    .returning();

  await recordAuditLog({
    institutionId: target.institutionId,
    actorUserId: auth.session.userId,
    action: 'org_level.created',
    targetType: 'org_level',
    targetId: created!.id,
  });

  return NextResponse.json({ level: created }, { status: 201 });
}

const reorderSchema = z.object({
  institutionId: z.string().uuid().optional(),
  levels: z.array(
    z.object({
      id: z.string().uuid(),
      singularLabel: z.string().min(2).max(60),
      pluralLabel: z.string().min(2).max(60),
      depthOrder: z.number().int().min(1).max(20),
      canHoldCourses: z.boolean(),
    }),
  ),
});

export async function PUT(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const parsed = reorderSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid hierarchy levels update' }, { status: 400 });
  }

  const auth = await requirePermission(req, 'org.manage', {
    institutionId: parsed.data.institutionId ?? undefined,
  });
  if (!auth.ok) return auth.response;

  const target = resolveTargetInstitutionId(auth.session, parsed.data.institutionId);
  if (!target.ok) return target.response;

  const db = getDb();
  for (const lvl of parsed.data.levels) {
    await db
      .update(orgLevelDefinitions)
      .set({
        singularLabel: lvl.singularLabel.trim(),
        pluralLabel: lvl.pluralLabel.trim(),
        depthOrder: lvl.depthOrder,
        canHoldCourses: lvl.canHoldCourses,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(orgLevelDefinitions.id, lvl.id),
          eq(orgLevelDefinitions.institutionId, target.institutionId),
        ),
      );
  }

  return NextResponse.json({ ok: true });
}
