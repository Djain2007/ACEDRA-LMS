import { NextResponse, type NextRequest } from 'next/server';
import { requireAuth, resolveTargetInstitutionId } from '@/server/auth/rbac';
import { getSettingValue } from '@/server/config/settings';
import { sanitizeSvg } from '@/server/security/sanitize';
import { storeUploadedFile } from '@/server/storage';

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;

  const target = resolveTargetInstitutionId(auth.session, req.nextUrl.searchParams.get('institutionId'));
  const institutionId = target.ok ? target.institutionId : auth.session.institutionId;

  const formData = await req.formData().catch(() => null);
  if (!formData) {
    return NextResponse.json({ error: 'Multipart form-data expected' }, { status: 400 });
  }

  const file = formData.get('file');
  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'A "file" field is required' }, { status: 400 });
  }

  const visibilityRaw = formData.get('visibility');
  const visibility =
    visibilityRaw === 'public' || visibilityRaw === 'private' ? visibilityRaw : 'institution';

  const maxMb = institutionId
    ? await getSettingValue<number>('storage.max_upload_mb', { institutionId }, 25)
    : 25;

  try {
    let buffer: Buffer = Buffer.from(await file.arrayBuffer());
    const mimeType = file.type || 'application/octet-stream';
    if (mimeType === 'image/svg+xml') {
      buffer = Buffer.from(sanitizeSvg(buffer.toString('utf8')), 'utf8');
    }
    const stored = await storeUploadedFile({
      institutionId,
      uploadedBy: auth.session.userId,
      originalName: file.name || 'upload.bin',
      mimeType,
      buffer,
      visibility,
      maxBytes: Number(maxMb) * 1024 * 1024,
    });
    return NextResponse.json({
      file: {
        id: stored.id,
        originalName: stored.originalName,
        mimeType: stored.mimeType,
        sizeBytes: stored.sizeBytes,
        url: `/api/v1/files/${stored.id}`,
      },
    }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'File upload failed' },
      { status: 400 },
    );
  }
}
