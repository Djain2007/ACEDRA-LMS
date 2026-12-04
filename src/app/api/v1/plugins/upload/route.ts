import { NextResponse, type NextRequest } from 'next/server';
import { getDb } from '@/server/db';
import { pluginInstallHistory, pluginPackages } from '@/server/db/schema';
import { requirePermission, resolveTargetInstitutionId } from '@/server/auth/rbac';
import { verifyCsrf, getClientIp } from '@/server/auth/session';
import { requireModuleEnabled } from '@/server/modules/registry';
import { getStorageAdapter } from '@/server/storage';
import { MAX_PLUGIN_ARCHIVE_BYTES, validatePluginZip } from '@/server/plugins/package-validator';
import { recordAuditLog } from '@/server/audit/logger';

export async function POST(req: NextRequest) {
  if (!verifyCsrf(req)) {
    return NextResponse.json({ error: 'Invalid origin' }, { status: 403 });
  }

  const auth = await requirePermission(req, 'plugins.manage');
  if (!auth.ok) return auth.response;

  const target = resolveTargetInstitutionId(auth.session);
  if (!target.ok) return target.response;

  const blocked = await requireModuleEnabled(target.institutionId, 'custom_plugins');
  if (blocked) return blocked;

  const formData = await req.formData().catch(() => null);
  if (!formData) {
    return NextResponse.json({ error: 'Expected multipart/form-data containing a .zip package' }, { status: 400 });
  }

  const file = formData.get('package') ?? formData.get('file');
  if (!file || !(file instanceof File)) {
    return NextResponse.json({ error: 'Missing ZIP file upload field ("package")' }, { status: 400 });
  }

  if (!file.name.toLowerCase().endsWith('.zip')) {
    return NextResponse.json({ error: 'Plugin upload must be a .zip package' }, { status: 400 });
  }

  if (file.size > MAX_PLUGIN_ARCHIVE_BYTES) {
    return NextResponse.json(
      { error: `Plugin archive exceeds ${MAX_PLUGIN_ARCHIVE_BYTES / (1024 * 1024)} MB limit` },
      { status: 400 },
    );
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const validation = validatePluginZip(buffer);

  if (!validation.valid || !validation.manifest) {
    return NextResponse.json(
      {
        error: validation.errors[0] ?? 'Plugin archive validation failed',
        errors: validation.errors,
        warnings: validation.warnings,
        checksumSha256: validation.checksumSha256,
      },
      { status: 400 },
    );
  }

  const storage = getStorageAdapter();
  const storageKey = `plugins/${target.institutionId}/${validation.manifest.id}-${validation.manifest.version}-${validation.checksumSha256.slice(0, 12)}.zip`;
  await storage.put(storageKey, buffer, 'application/zip');

  const db = getDb();
  const [pkg] = await db
    .insert(pluginPackages)
    .values({
      pluginId: validation.manifest.id,
      institutionId: target.institutionId,
      version: validation.manifest.version,
      manifestJson: validation.manifest as unknown as Record<string, unknown>,
      checksumSha256: validation.checksumSha256,
      signatureStatus: 'unsigned',
      validationStatus: 'pending_review',
      validationReportJson: {
        fileList: validation.fileList,
        totalUncompressedBytes: validation.totalUncompressedBytes,
        warnings: validation.warnings,
      },
      storageKey,
      uploadedBy: auth.session.userId,
    })
    .returning();

  await db.insert(pluginInstallHistory).values({
    institutionId: target.institutionId,
    pluginId: validation.manifest.id,
    action: 'uploaded',
    toVersion: validation.manifest.version,
    actorUserId: auth.session.userId,
    detailsJson: {
      packageId: pkg!.id,
      checksumSha256: validation.checksumSha256,
      fileCount: validation.fileList.length,
    },
  });

  await recordAuditLog({
    institutionId: target.institutionId,
    actorUserId: auth.session.userId,
    action: 'plugin.package_uploaded',
    targetType: 'plugin_package',
    targetId: pkg!.id,
    ipAddress: getClientIp(req),
    metadata: {
      pluginId: validation.manifest.id,
      version: validation.manifest.version,
      checksumSha256: validation.checksumSha256,
    },
  });

  return NextResponse.json(
    {
      package: pkg,
      validationReport: {
        checksumSha256: validation.checksumSha256,
        fileList: validation.fileList,
        totalUncompressedBytes: validation.totalUncompressedBytes,
        warnings: validation.warnings,
      },
    },
    { status: 201 },
  );
}
