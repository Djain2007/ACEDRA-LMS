import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { and, eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { institutionModules } from '@/server/db/schema';
import { requirePermission, resolveTargetInstitutionId } from '@/server/auth/rbac';
import {
  MODULE_CATALOG,
  MODULE_PRESETS,
  canDisableModule,
  getEnabledModulesMap,
  provisionInstitutionModules,
  validateModuleSelection,
  type ModulePresetKey,
} from '@/server/modules/registry';
import { cacheInvalidatePrefix } from '@/server/cache';
import { recordAuditLog } from '@/server/audit/logger';

export async function GET(req: NextRequest) {
  const auth = await requirePermission(req, 'settings.view');
  if (!auth.ok) return auth.response;

  const target = resolveTargetInstitutionId(auth.session);
  if (!target.ok) return target.response;

  const enabledMap = await getEnabledModulesMap(target.institutionId);

  return NextResponse.json({
    modules: MODULE_CATALOG.map((m) => ({
      ...m,
      enabled: enabledMap[m.key] !== false,
    })),
    presets: MODULE_PRESETS,
  });
}

const patchModuleSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('toggle'),
    moduleKey: z.string().min(1),
    enabled: z.boolean(),
  }),
  z.object({
    action: z.literal('apply_preset'),
    preset: z.enum(['basic', 'university', 'school', 'corporate', 'full']),
  }),
  z.object({
    action: z.literal('set_batch'),
    enabledKeys: z.array(z.string()),
  }),
]);

export async function PATCH(req: NextRequest) {
  const auth = await requirePermission(req, 'settings.manage');
  if (!auth.ok) return auth.response;

  const target = resolveTargetInstitutionId(auth.session);
  if (!target.ok) return target.response;

  const body = await req.json().catch(() => null);
  const parsed = patchModuleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid module update payload' }, { status: 400 });
  }

  const db = getDb();
  const instId = target.institutionId;
  const currentMap = await getEnabledModulesMap(instId);
  const currentSet = new Set(Object.entries(currentMap).filter(([, v]) => v).map(([k]) => k));

  if (parsed.data.action === 'toggle') {
    const { moduleKey, enabled } = parsed.data;
    const def = MODULE_CATALOG.find((m) => m.key === moduleKey);
    if (!def) return NextResponse.json({ error: 'Unknown module key' }, { status: 404 });

    if (!enabled) {
      const check = canDisableModule(moduleKey, currentSet);
      if (!check.allowed) {
        return NextResponse.json({ error: check.reason, blockedBy: check.blockedBy }, { status: 400 });
      }
    } else {
      // Automatically enable dependencies when enabling a module
      for (const dep of def.dependsOn) {
        currentSet.add(dep);
      }
      currentSet.add(moduleKey);
    }

    const nextKeys = enabled ? Array.from(currentSet) : Array.from(currentSet).filter((k) => k !== moduleKey);
    await syncInstitutionModules(db, instId, nextKeys);

    await recordAuditLog({
      institutionId: instId,
      actorUserId: auth.session.userId,
      action: enabled ? 'module.enabled' : 'module.disabled',
      targetType: 'module',
      targetId: moduleKey,
    });
    return NextResponse.json({ ok: true });
  }

  const targetKeys =
    parsed.data.action === 'apply_preset'
      ? MODULE_PRESETS[parsed.data.preset as ModulePresetKey].keys
      : parsed.data.enabledKeys;

  const validated = validateModuleSelection(targetKeys);
  if (!validated.valid) {
    return NextResponse.json({ error: validated.errors.join(' ') }, { status: 400 });
  }

  await syncInstitutionModules(db, instId, validated.normalized);
  await recordAuditLog({
    institutionId: instId,
    actorUserId: auth.session.userId,
    action: 'modules.updated',
    targetType: 'institution',
    targetId: instId,
    metadata: { count: validated.normalized.length },
  });

  return NextResponse.json({ ok: true });
}

async function syncInstitutionModules(
  db: ReturnType<typeof getDb>,
  institutionId: string,
  enabledKeys: string[],
) {
  await provisionInstitutionModules(institutionId, enabledKeys);
  const enabledSet = new Set(enabledKeys);
  for (const mod of MODULE_CATALOG) {
    const state = mod.isCore ? true : enabledSet.has(mod.key);
    await db
      .update(institutionModules)
      .set({ enabled: state, updatedAt: new Date() })
      .where(and(eq(institutionModules.institutionId, institutionId), eq(institutionModules.moduleKey, mod.key)));
  }
  cacheInvalidatePrefix(`modules:${institutionId}`);
}
