import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { requirePermission, resolveTargetInstitutionId } from '@/server/auth/rbac';
import { verifyCsrf, getClientIp } from '@/server/auth/session';
import {
  approveAndInstallPackage,
  executeUploadedPluginHook,
  listInstitutionPlugins,
  rejectPluginPackage,
  rollbackInstitutionPlugin,
  setInstitutionPluginState,
  uninstallInstitutionPlugin,
} from '@/server/plugins/registry';
import { recordAuditLog } from '@/server/audit/logger';

export async function GET(req: NextRequest) {
  const auth = await requirePermission(req, 'plugins.manage');
  if (!auth.ok) return auth.response;

  const target = resolveTargetInstitutionId(auth.session);
  if (!target.ok) return target.response;

  const data = await listInstitutionPlugins(target.institutionId);
  return NextResponse.json({
    plugins: data.plugins,
    packages: data.packages,
    history: data.history,
    pendingReviewCount: data.packages.filter((p) => p.validationStatus === 'pending_review').length,
  });
}

const patchPluginSchema = z.union([
  z.object({
    pluginId: z.string().min(1),
    enabled: z.boolean(),
    configJson: z.record(z.unknown()).optional(),
  }),
  z.object({
    action: z.literal('approve_package'),
    packageId: z.string().uuid(),
  }),
  z.object({
    action: z.literal('reject_package'),
    packageId: z.string().uuid(),
    reason: z.string().max(400).optional(),
  }),
  z.object({
    action: z.literal('rollback'),
    pluginId: z.string().min(1),
  }),
  z.object({
    action: z.literal('uninstall'),
    pluginId: z.string().min(1),
  }),
  z.object({
    action: z.literal('test_hook'),
    pluginId: z.string().min(1),
    hookName: z.string().min(1),
    payload: z.record(z.unknown()).optional(),
  }),
]);

export async function PATCH(req: NextRequest) {
  if (!verifyCsrf(req)) {
    return NextResponse.json({ error: 'Invalid origin' }, { status: 403 });
  }

  const auth = await requirePermission(req, 'plugins.manage');
  if (!auth.ok) return auth.response;

  const target = resolveTargetInstitutionId(auth.session);
  if (!target.ok) return target.response;

  const body = await req.json().catch(() => null);
  const parsed = patchPluginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid plugin action payload' }, { status: 400 });
  }

  const data = parsed.data;
  const instId = target.institutionId;

  try {
    if ('enabled' in data) {
      await setInstitutionPluginState({
        institutionId: instId,
        pluginId: data.pluginId,
        enabled: data.enabled,
        configJson: data.configJson,
        actorUserId: auth.session.userId,
      });

      await recordAuditLog({
        institutionId: instId,
        actorUserId: auth.session.userId,
        action: data.enabled ? 'plugin.enabled' : 'plugin.disabled',
        targetType: 'plugin',
        targetId: data.pluginId,
        ipAddress: getClientIp(req),
      });

      return NextResponse.json({ ok: true });
    }

    if (data.action === 'approve_package') {
      const installed = await approveAndInstallPackage({
        institutionId: instId,
        packageId: data.packageId,
        actorUserId: auth.session.userId,
      });
      await recordAuditLog({
        institutionId: instId,
        actorUserId: auth.session.userId,
        action: 'plugin.package_approved',
        targetType: 'plugin_package',
        targetId: data.packageId,
        ipAddress: getClientIp(req),
        metadata: installed,
      });
      return NextResponse.json({ ok: true, ...installed });
    }

    if (data.action === 'reject_package') {
      await rejectPluginPackage({
        institutionId: instId,
        packageId: data.packageId,
        actorUserId: auth.session.userId,
        reason: data.reason,
      });
      return NextResponse.json({ ok: true });
    }

    if (data.action === 'rollback') {
      const res = await rollbackInstitutionPlugin({
        institutionId: instId,
        pluginId: data.pluginId,
        actorUserId: auth.session.userId,
      });
      return NextResponse.json({ ok: true, ...res });
    }

    if (data.action === 'uninstall') {
      await uninstallInstitutionPlugin({
        institutionId: instId,
        pluginId: data.pluginId,
        actorUserId: auth.session.userId,
      });
      return NextResponse.json({ ok: true });
    }

    if (data.action === 'test_hook') {
      const result = await executeUploadedPluginHook({
        institutionId: instId,
        pluginId: data.pluginId,
        hookName: data.hookName,
        payload: data.payload,
      });
      return NextResponse.json({ ok: result.ok, result }, { status: result.ok ? 200 : 400 });
    }
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Plugin operation failed' },
      { status: 400 },
    );
  }

  return NextResponse.json({ ok: true });
}
