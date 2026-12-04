import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { and, eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { courses, orgUnits } from '@/server/db/schema';
import { requirePermission, resolveTargetInstitutionId } from '@/server/auth/rbac';
import {
  clearSettingOverride,
  resolveSettings,
  setSettingOverride,
  type SettingScopeType,
} from '@/server/config/settings';
import { recordAuditLog } from '@/server/audit/logger';

export async function GET(req: NextRequest) {
  const scopeType = (req.nextUrl.searchParams.get('scopeType') ?? 'institution') as SettingScopeType;
  const orgUnitId = req.nextUrl.searchParams.get('orgUnitId');
  const courseId = req.nextUrl.searchParams.get('courseId');
  const requestedInst = req.nextUrl.searchParams.get('institutionId');

  if (scopeType === 'platform') {
    const auth = await requirePermission(req, 'platform.settings.manage', { institutionId: null });
    if (!auth.ok) return auth.response;
    const settings = await resolveSettings({});
    return NextResponse.json({ settings });
  }

  const auth = await requirePermission(req, 'settings.view', {
    institutionId: requestedInst ?? undefined,
    orgUnitId: orgUnitId ?? undefined,
    courseId: courseId ?? undefined,
  });
  if (!auth.ok) return auth.response;

  const target = resolveTargetInstitutionId(auth.session, requestedInst);
  if (!target.ok) return target.response;

  const settings = await resolveSettings({
    institutionId: target.institutionId,
    orgUnitId,
    courseId,
  });

  return NextResponse.json({ settings });
}

const putSchema = z.object({
  key: z.string().min(1),
  scopeType: z.enum(['platform', 'institution', 'org_unit', 'course']),
  scopeId: z.string().min(1),
  institutionId: z.string().uuid().nullable().optional(),
  value: z.unknown(),
  isLocked: z.boolean().optional(),
  resetToInherited: z.boolean().optional(),
});

export async function PUT(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const parsed = putSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid setting payload' }, { status: 400 });
  }

  const { key, scopeType, scopeId, value, isLocked, resetToInherited } = parsed.data;

  if (scopeType === 'platform') {
    const auth = await requirePermission(req, 'platform.settings.manage', { institutionId: null });
    if (!auth.ok) return auth.response;

    if (resetToInherited) {
      await clearSettingOverride({ key, scopeType: 'platform', scopeId: 'global' });
    } else {
      await setSettingOverride({
        key,
        scopeType: 'platform',
        scopeId: 'global',
        institutionId: null,
        value,
        isLocked,
        updatedBy: auth.session.userId,
      });
    }
    return NextResponse.json({ ok: true });
  }

  const auth = await requirePermission(req, 'settings.manage', {
    institutionId: parsed.data.institutionId ?? undefined,
    orgUnitId: scopeType === 'org_unit' ? scopeId : undefined,
    courseId: scopeType === 'course' ? scopeId : undefined,
  });
  if (!auth.ok) return auth.response;

  const target = resolveTargetInstitutionId(auth.session, parsed.data.institutionId);
  if (!target.ok) return target.response;

  const effectiveScopeId = scopeType === 'institution' ? target.institutionId : scopeId;
  const db = getDb();

  if (scopeType === 'org_unit') {
    const [unit] = await db
      .select({ id: orgUnits.id })
      .from(orgUnits)
      .where(and(eq(orgUnits.id, effectiveScopeId), eq(orgUnits.institutionId, target.institutionId)))
      .limit(1);
    if (!unit) {
      return NextResponse.json({ error: 'Organizational unit not found in target institution' }, { status: 404 });
    }
  } else if (scopeType === 'course') {
    const [course] = await db
      .select({ id: courses.id })
      .from(courses)
      .where(and(eq(courses.id, effectiveScopeId), eq(courses.institutionId, target.institutionId)))
      .limit(1);
    if (!course) {
      return NextResponse.json({ error: 'Course not found in target institution' }, { status: 404 });
    }
  }

  try {
    if (resetToInherited) {
      await clearSettingOverride({
        key,
        scopeType,
        scopeId: effectiveScopeId,
        institutionId: target.institutionId,
      });
    } else {
      await setSettingOverride({
        key,
        scopeType,
        scopeId: effectiveScopeId,
        institutionId: target.institutionId,
        value,
        isLocked,
        updatedBy: auth.session.userId,
      });
    }
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to update setting' },
      { status: 400 },
    );
  }

  await recordAuditLog({
    institutionId: target.institutionId,
    actorUserId: auth.session.userId,
    action: resetToInherited ? 'setting.reset' : 'setting.updated',
    targetType: 'setting',
    targetId: key,
    metadata: { scopeType, scopeId: effectiveScopeId, isLocked },
  });

  return NextResponse.json({ ok: true });
}
