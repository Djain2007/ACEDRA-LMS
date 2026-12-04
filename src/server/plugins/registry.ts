import { and, desc, eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import {
  institutionPlugins,
  pluginInstallHistory,
  pluginPackages,
  plugins,
} from '@/server/db/schema';
import { ensureGlobalCatalogs } from '@/server/db/bootstrap';
import { getStorageAdapter } from '@/server/storage';
import { extractZipEntries, type PluginManifest } from './package-validator';
import { runPluginHookInSandbox } from './sandbox-runner';

export async function listInstitutionPlugins(institutionId: string) {
  const db = getDb();
  await ensureGlobalCatalogs(db);

  const [catalog, instStates, packages, history] = await Promise.all([
    db.select().from(plugins),
    db
      .select()
      .from(institutionPlugins)
      .where(eq(institutionPlugins.institutionId, institutionId)),
    db
      .select()
      .from(pluginPackages)
      .where(eq(pluginPackages.institutionId, institutionId))
      .orderBy(desc(pluginPackages.createdAt)),
    db
      .select()
      .from(pluginInstallHistory)
      .where(eq(pluginInstallHistory.institutionId, institutionId))
      .orderBy(desc(pluginInstallHistory.createdAt))
      .limit(50),
  ]);

  const stateMap = new Map(instStates.map((s) => [s.pluginId, s]));
  const visiblePlugins = catalog
    .filter((p) => p.isBuiltin || stateMap.has(p.id) || packages.some((pkg) => pkg.pluginId === p.id && pkg.validationStatus === 'approved'))
    .map((p) => {
      const state = stateMap.get(p.id);
      return {
        ...p,
        enabled: state ? state.enabled : p.isBuiltin,
        installed: p.isBuiltin || Boolean(state),
        installedVersion: state?.installedVersion ?? p.version,
        previousVersion: state?.previousVersion ?? null,
        configJson: state?.configJson ?? {},
        healthStatus: state?.healthStatus ?? 'healthy',
      };
    });

  return {
    plugins: visiblePlugins,
    packages,
    history,
  };
}

export async function setInstitutionPluginState(params: {
  institutionId: string;
  pluginId: string;
  enabled: boolean;
  configJson?: Record<string, unknown>;
  actorUserId?: string;
}) {
  const db = getDb();
  const [plugin] = await db.select().from(plugins).where(eq(plugins.id, params.pluginId)).limit(1);
  if (!plugin) throw new Error('Plugin not found in registry');
  if (plugin.isCore && !params.enabled) {
    throw new Error('Core plugins cannot be disabled');
  }

  const [existing] = await db
    .select()
    .from(institutionPlugins)
    .where(and(eq(institutionPlugins.institutionId, params.institutionId), eq(institutionPlugins.pluginId, params.pluginId)))
    .limit(1);

  if (existing) {
    await db
      .update(institutionPlugins)
      .set({
        enabled: params.enabled,
        configJson: params.configJson ?? existing.configJson,
        updatedAt: new Date(),
      })
      .where(eq(institutionPlugins.id, existing.id));
  } else {
    await db.insert(institutionPlugins).values({
      institutionId: params.institutionId,
      pluginId: params.pluginId,
      enabled: params.enabled,
      installedVersion: plugin.version,
      configJson: params.configJson ?? {},
    });
  }

  await db.insert(pluginInstallHistory).values({
    institutionId: params.institutionId,
    pluginId: params.pluginId,
    action: params.configJson && (!existing || existing.enabled === params.enabled)
      ? 'configured'
      : params.enabled
        ? 'enabled'
        : 'disabled',
    toVersion: existing?.installedVersion ?? plugin.version,
    actorUserId: params.actorUserId ?? null,
    detailsJson: { enabled: params.enabled },
  });
}

export async function approveAndInstallPackage(params: {
  institutionId: string;
  packageId: string;
  actorUserId: string;
}) {
  const db = getDb();
  const [pkg] = await db
    .select()
    .from(pluginPackages)
    .where(and(eq(pluginPackages.id, params.packageId), eq(pluginPackages.institutionId, params.institutionId)))
    .limit(1);

  if (!pkg) throw new Error('Plugin package not found');
  if (pkg.validationStatus === 'rejected') {
    throw new Error('Rejected plugin packages cannot be installed');
  }

  const manifest = pkg.manifestJson as unknown as PluginManifest;

  // Dependency check against installed/enabled plugins
  if (Array.isArray(manifest.dependencies) && manifest.dependencies.length > 0) {
    const installed = await db
      .select()
      .from(institutionPlugins)
      .where(eq(institutionPlugins.institutionId, params.institutionId));
    const activeIds = new Set(installed.filter((i) => i.enabled).map((i) => i.pluginId));
    for (const dep of manifest.dependencies) {
      if (!activeIds.has(dep)) {
        throw new Error(`Missing active dependency plugin: ${dep}`);
      }
    }
  }

  const [existingCatalog] = await db
    .select({ id: plugins.id, isBuiltin: plugins.isBuiltin, isCore: plugins.isCore })
    .from(plugins)
    .where(eq(plugins.id, manifest.id))
    .limit(1);

  if (existingCatalog?.isBuiltin || existingCatalog?.isCore) {
    throw new Error(`Plugin ID "${manifest.id}" is reserved by a built-in core plugin`);
  }

  if (existingCatalog) {
    const [otherTenantUse] = await db
      .select({ institutionId: institutionPlugins.institutionId })
      .from(institutionPlugins)
      .where(eq(institutionPlugins.pluginId, manifest.id))
      .limit(1);
    if (otherTenantUse && otherTenantUse.institutionId !== params.institutionId) {
      throw new Error(`Plugin ID "${manifest.id}" is already registered by another institution`);
    }
  }

  // Upsert plugin catalog metadata
  await db
    .insert(plugins)
    .values({
      id: manifest.id,
      name: manifest.name,
      version: manifest.version,
      category: manifest.category ?? 'Extension',
      description: manifest.description,
      author: manifest.author,
      license: manifest.license ?? 'Apache-2.0',
      minAcedraVersion: manifest.minAcedraVersion ?? '1.0.0',
      dependenciesJson: manifest.dependencies ?? [],
      extensionPointsJson: manifest.hooks ?? [],
      entryPoint: manifest.entry ?? 'index.js',
      isBuiltin: false,
      permissionsJson: manifest.permissions ?? [],
      settingsSchemaJson: manifest.settingsSchema ?? [],
      isCore: false,
    })
    .onConflictDoUpdate({
      target: plugins.id,
      set: {
        name: manifest.name,
        version: manifest.version,
        category: manifest.category ?? 'Extension',
        description: manifest.description,
        author: manifest.author,
        minAcedraVersion: manifest.minAcedraVersion ?? '1.0.0',
        dependenciesJson: manifest.dependencies ?? [],
        extensionPointsJson: manifest.hooks ?? [],
        entryPoint: manifest.entry ?? 'index.js',
        permissionsJson: manifest.permissions ?? [],
        settingsSchemaJson: manifest.settingsSchema ?? [],
      },
    });

  const [existingInst] = await db
    .select()
    .from(institutionPlugins)
    .where(and(eq(institutionPlugins.institutionId, params.institutionId), eq(institutionPlugins.pluginId, manifest.id)))
    .limit(1);

  const defaultCfg: Record<string, unknown> = {};
  for (const field of manifest.settingsSchema ?? []) {
    if (field.default !== undefined) defaultCfg[field.key] = field.default;
  }

  const prevVer = existingInst?.installedVersion ?? null;
  if (existingInst) {
    await db
      .update(institutionPlugins)
      .set({
        previousVersion: prevVer,
        installedVersion: manifest.version,
        enabled: true,
        configJson: { ...defaultCfg, ...existingInst.configJson },
        healthStatus: 'healthy',
        updatedAt: new Date(),
      })
      .where(eq(institutionPlugins.id, existingInst.id));
  } else {
    await db.insert(institutionPlugins).values({
      institutionId: params.institutionId,
      pluginId: manifest.id,
      enabled: true,
      installedVersion: manifest.version,
      configJson: defaultCfg,
      healthStatus: 'healthy',
    });
  }

  await db
    .update(pluginPackages)
    .set({
      validationStatus: 'approved',
      approvedBy: params.actorUserId,
    })
    .where(eq(pluginPackages.id, pkg.id));

  await db.insert(pluginInstallHistory).values({
    institutionId: params.institutionId,
    pluginId: manifest.id,
    action: existingInst ? 'upgraded' : 'installed',
    fromVersion: prevVer,
    toVersion: manifest.version,
    actorUserId: params.actorUserId,
    detailsJson: { checksumSha256: pkg.checksumSha256, packageId: pkg.id },
  });

  return { pluginId: manifest.id, version: manifest.version };
}

export async function rejectPluginPackage(params: {
  institutionId: string;
  packageId: string;
  actorUserId: string;
  reason?: string;
}) {
  const db = getDb();
  const [pkg] = await db
    .select()
    .from(pluginPackages)
    .where(and(eq(pluginPackages.id, params.packageId), eq(pluginPackages.institutionId, params.institutionId)))
    .limit(1);
  if (!pkg) throw new Error('Plugin package not found');

  await db
    .update(pluginPackages)
    .set({ validationStatus: 'rejected' })
    .where(eq(pluginPackages.id, pkg.id));

  await db.insert(pluginInstallHistory).values({
    institutionId: params.institutionId,
    pluginId: pkg.pluginId,
    action: 'rejected',
    toVersion: pkg.version,
    actorUserId: params.actorUserId,
    detailsJson: { reason: params.reason ?? 'Rejected by administrator', packageId: pkg.id },
  });
}

export async function rollbackInstitutionPlugin(params: {
  institutionId: string;
  pluginId: string;
  actorUserId: string;
}) {
  const db = getDb();
  const [state] = await db
    .select()
    .from(institutionPlugins)
    .where(and(eq(institutionPlugins.institutionId, params.institutionId), eq(institutionPlugins.pluginId, params.pluginId)))
    .limit(1);

  if (!state || !state.previousVersion) {
    throw new Error('No previous version recorded for rollback.');
  }

  const targetVersion = state.previousVersion;
  await db
    .update(institutionPlugins)
    .set({
      installedVersion: targetVersion,
      previousVersion: state.installedVersion,
      updatedAt: new Date(),
    })
    .where(eq(institutionPlugins.id, state.id));

  await db.insert(pluginInstallHistory).values({
    institutionId: params.institutionId,
    pluginId: params.pluginId,
    action: 'rolled_back',
    fromVersion: state.installedVersion,
    toVersion: targetVersion,
    actorUserId: params.actorUserId,
    detailsJson: {},
  });

  return { version: targetVersion };
}

export async function uninstallInstitutionPlugin(params: {
  institutionId: string;
  pluginId: string;
  actorUserId: string;
}) {
  const db = getDb();
  const [plugin] = await db.select().from(plugins).where(eq(plugins.id, params.pluginId)).limit(1);
  if (!plugin) throw new Error('Plugin not found');
  if (plugin.isBuiltin || plugin.isCore) {
    throw new Error('Built-in plugins cannot be uninstalled; disable them instead.');
  }

  await db
    .delete(institutionPlugins)
    .where(and(eq(institutionPlugins.institutionId, params.institutionId), eq(institutionPlugins.pluginId, params.pluginId)));

  await db.insert(pluginInstallHistory).values({
    institutionId: params.institutionId,
    pluginId: params.pluginId,
    action: 'uninstalled',
    fromVersion: plugin.version,
    actorUserId: params.actorUserId,
    detailsJson: {},
  });
}

export async function executeUploadedPluginHook(params: {
  institutionId: string;
  pluginId: string;
  hookName: string;
  payload?: Record<string, unknown>;
}) {
  const db = getDb();
  const [state] = await db
    .select()
    .from(institutionPlugins)
    .where(and(eq(institutionPlugins.institutionId, params.institutionId), eq(institutionPlugins.pluginId, params.pluginId)))
    .limit(1);

  if (!state || !state.enabled) {
    throw new Error('Plugin must be installed and enabled to execute hooks.');
  }

  const [pkg] = await db
    .select()
    .from(pluginPackages)
    .where(
      and(
        eq(pluginPackages.institutionId, params.institutionId),
        eq(pluginPackages.pluginId, params.pluginId),
        eq(pluginPackages.version, state.installedVersion),
        eq(pluginPackages.validationStatus, 'approved'),
      ),
    )
    .orderBy(desc(pluginPackages.createdAt))
    .limit(1);

  if (!pkg) {
    throw new Error('Approved plugin archive not found for installed version.');
  }

  const storage = getStorageAdapter();
  const zipBuf = await storage.get(pkg.storageKey);
  const entries = extractZipEntries(zipBuf);
  const manifest = pkg.manifestJson as unknown as PluginManifest;
  const entryPath = (manifest.entry ?? 'index.js').replace(/^\.\//, '');
  const entryFile = entries.find((e) => e.name === entryPath);
  if (!entryFile) {
    throw new Error('Entry module missing inside stored archive.');
  }

  return runPluginHookInSandbox({
    pluginId: params.pluginId,
    version: state.installedVersion,
    institutionId: params.institutionId,
    entrySource: entryFile.content.toString('utf8'),
    declaredPermissions: manifest.permissions ?? [],
    hookName: params.hookName,
    payload: params.payload,
    configJson: state.configJson,
  });
}
