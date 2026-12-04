import { and, eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { ensureMigrated } from '@/server/db/migrate';
import { ensureGlobalCatalogs } from '@/server/db/bootstrap';
import { orgUnits, settingDefinitions, settingValues } from '@/server/db/schema';

export type SettingScopeType = 'platform' | 'institution' | 'org_unit' | 'course';

export interface ResolvedSetting {
  key: string;
  category: string;
  label: string;
  description: string;
  valueType: string;
  value: unknown;
  inheritedValue: unknown;
  source: SettingScopeType;
  isOverridden: boolean;
  lockedByParent: boolean;
  isLockedHere: boolean;
  allowInstitutionOverride: boolean;
  allowOrgUnitOverride: boolean;
  allowCourseOverride: boolean;
}

async function getOrgUnitAncestorChain(institutionId: string, orgUnitId: string): Promise<string[]> {
  const db = getDb();
  const allUnits = await db
    .select({ id: orgUnits.id, parentId: orgUnits.parentId })
    .from(orgUnits)
    .where(eq(orgUnits.institutionId, institutionId));

  const parentMap = new Map<string, string | null>(allUnits.map((u) => [u.id, u.parentId]));
  const chain: string[] = [];
  let current: string | null | undefined = orgUnitId;
  const seen = new Set<string>();
  while (current && !seen.has(current)) {
    seen.add(current);
    chain.unshift(current); // Root ancestor first, target orgUnitId last
    current = parentMap.get(current);
  }
  return chain;
}

export async function resolveSettings(params: {
  institutionId?: string | null;
  orgUnitId?: string | null;
  courseId?: string | null;
}): Promise<ResolvedSetting[]> {
  await ensureMigrated();
  const db = getDb();
  await ensureGlobalCatalogs(db);

  const defs = await db.select().from(settingDefinitions);
  const allValues = await db.select().from(settingValues);

  const valueIndex = new Map<string, typeof settingValues.$inferSelect>();
  for (const val of allValues) {
    valueIndex.set(`${val.settingKey}:${val.scopeType}:${val.scopeId}`, val);
  }

  const orgChain =
    params.institutionId && params.orgUnitId
      ? await getOrgUnitAncestorChain(params.institutionId, params.orgUnitId)
      : [];

  const targetScope: SettingScopeType = params.courseId
    ? 'course'
    : params.orgUnitId
      ? 'org_unit'
      : params.institutionId
        ? 'institution'
        : 'platform';

  return defs.map((def) => {
    let value: unknown = def.defaultValue;
    let inheritedValue: unknown = def.defaultValue;
    let source: SettingScopeType = 'platform';
    let lockedByParent = false;
    let isLockedHere = false;
    let isOverridden = false;

    const platVal = valueIndex.get(`${def.key}:platform:global`);
    if (platVal) {
      value = platVal.valueJson;
      inheritedValue = platVal.valueJson;
      if (targetScope === 'platform') {
        isLockedHere = platVal.isLocked;
        isOverridden = true;
      } else if (platVal.isLocked) {
        lockedByParent = true;
      }
    }

    if (params.institutionId && !lockedByParent && def.allowInstitutionOverride) {
      const instVal = valueIndex.get(`${def.key}:institution:${params.institutionId}`);
      if (instVal) {
        if (targetScope !== 'institution') {
          inheritedValue = instVal.valueJson;
          if (instVal.isLocked) lockedByParent = true;
        } else {
          isOverridden = true;
          isLockedHere = instVal.isLocked;
        }
        value = instVal.valueJson;
        source = 'institution';
      }
    }

    if (orgChain.length > 0 && !lockedByParent && def.allowOrgUnitOverride) {
      for (const unitId of orgChain) {
        const unitVal = valueIndex.get(`${def.key}:org_unit:${unitId}`);
        if (unitVal) {
          const isTargetUnit = targetScope === 'org_unit' && unitId === params.orgUnitId;
          if (!isTargetUnit) {
            inheritedValue = unitVal.valueJson;
            if (unitVal.isLocked) lockedByParent = true;
          } else {
            isOverridden = true;
            isLockedHere = unitVal.isLocked;
          }
          value = unitVal.valueJson;
          source = 'org_unit';
          if (unitVal.isLocked && !isTargetUnit) break;
        }
      }
    }

    if (params.courseId && !lockedByParent && def.allowCourseOverride) {
      const courseVal = valueIndex.get(`${def.key}:course:${params.courseId}`);
      if (courseVal) {
        value = courseVal.valueJson;
        source = 'course';
        isOverridden = true;
        isLockedHere = courseVal.isLocked;
      }
    }

    return {
      key: def.key,
      category: def.category,
      label: def.label,
      description: def.description,
      valueType: def.valueType,
      value,
      inheritedValue,
      source,
      isOverridden,
      lockedByParent,
      isLockedHere,
      allowInstitutionOverride: def.allowInstitutionOverride,
      allowOrgUnitOverride: def.allowOrgUnitOverride,
      allowCourseOverride: def.allowCourseOverride,
    };
  });
}

export async function getSettingValue<T = unknown>(
  key: string,
  scope: { institutionId?: string | null; orgUnitId?: string | null; courseId?: string | null },
  fallback?: T,
): Promise<T> {
  const all = await resolveSettings(scope);
  const found = all.find((s) => s.key === key);
  return (found ? found.value : fallback) as T;
}

export async function setSettingOverride(params: {
  key: string;
  scopeType: SettingScopeType;
  scopeId: string;
  institutionId: string | null;
  value: unknown;
  isLocked?: boolean;
  updatedBy?: string | null;
}): Promise<void> {
  await ensureMigrated();
  const db = getDb();
  await ensureGlobalCatalogs(db);

  const [def] = await db
    .select()
    .from(settingDefinitions)
    .where(eq(settingDefinitions.key, params.key))
    .limit(1);
  if (!def) throw new Error(`Unknown setting key: ${params.key}`);

  if (params.scopeType === 'institution' && !def.allowInstitutionOverride) {
    throw new Error(`Setting "${params.key}" cannot be overridden at institution level`);
  }
  if (params.scopeType === 'org_unit' && !def.allowOrgUnitOverride) {
    throw new Error(`Setting "${params.key}" cannot be overridden at organizational unit level`);
  }
  if (params.scopeType === 'course' && !def.allowCourseOverride) {
    throw new Error(`Setting "${params.key}" cannot be overridden at course level`);
  }

  // Verify not locked by parent
  if (params.scopeType !== 'platform') {
    const resolved = await resolveSettings({
      institutionId: params.institutionId,
      orgUnitId: params.scopeType === 'org_unit' ? params.scopeId : null,
      courseId: params.scopeType === 'course' ? params.scopeId : null,
    });
    const current = resolved.find((s) => s.key === params.key);
    if (current?.lockedByParent) {
      throw new Error(`Setting "${params.key}" is locked by a parent scope`);
    }
  }

  const existing = await db
    .select({ id: settingValues.id })
    .from(settingValues)
    .where(
      and(
        eq(settingValues.settingKey, params.key),
        eq(settingValues.scopeType, params.scopeType),
        eq(settingValues.scopeId, params.scopeId),
      ),
    )
    .limit(1);

  if (existing[0]) {
    await db
      .update(settingValues)
      .set({
        valueJson: params.value,
        isLocked: params.isLocked ?? false,
        updatedBy: params.updatedBy ?? null,
        updatedAt: new Date(),
      })
      .where(eq(settingValues.id, existing[0].id));
  } else {
    await db.insert(settingValues).values({
      settingKey: params.key,
      scopeType: params.scopeType,
      scopeId: params.scopeId,
      institutionId: params.institutionId,
      valueJson: params.value,
      isLocked: params.isLocked ?? false,
      updatedBy: params.updatedBy ?? null,
    });
  }
}

export async function clearSettingOverride(params: {
  key: string;
  scopeType: SettingScopeType;
  scopeId: string;
  institutionId?: string | null;
}): Promise<void> {
  await ensureMigrated();
  const db = getDb();
  const conditions = [
    eq(settingValues.settingKey, params.key),
    eq(settingValues.scopeType, params.scopeType),
    eq(settingValues.scopeId, params.scopeId),
  ];
  if (params.institutionId) {
    conditions.push(eq(settingValues.institutionId, params.institutionId));
  }
  await db.delete(settingValues).where(and(...conditions));
}
