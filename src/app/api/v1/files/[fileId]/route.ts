import { NextResponse, type NextRequest } from 'next/server';
import { hasPermission } from '@/server/auth/rbac';
import { getRequestSession } from '@/server/auth/session';
import { loadStoredFile } from '@/server/storage';

const FORCE_ATTACHMENT_MIME_TYPES = new Set([
  'image/svg+xml',
  'application/xml',
  'text/xml',
  'text/html',
]);

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ fileId: string }> },
) {
  const { fileId } = await context.params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(fileId)) {
    return NextResponse.json({ error: 'File not found' }, { status: 404 });
  }

  const loaded = await loadStoredFile(fileId).catch(() => null);
  if (!loaded) {
    return NextResponse.json({ error: 'File not found' }, { status: 404 });
  }

  const { record, buffer } = loaded;
  if (record.visibility !== 'public') {
    const session = await getRequestSession(req);
    if (!session) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }
    if (
      record.institutionId &&
      !session.isPlatformUser &&
      session.institutionId !== record.institutionId
    ) {
      return NextResponse.json({ error: 'Cross-institution file access denied' }, { status: 403 });
    }
    if (record.visibility === 'private') {
      const isUploader = record.uploadedBy === session.userId;
      const isAdmin =
        session.isPlatformUser ||
        (await hasPermission(session, 'users.manage', { institutionId: record.institutionId }));
      if (!isUploader && !isAdmin) {
        return NextResponse.json({ error: 'Private file access denied' }, { status: 403 });
      }
    }
  }

  const forceAttachment = FORCE_ATTACHMENT_MIME_TYPES.has(record.mimeType.toLowerCase());
  const disposition = forceAttachment ? 'attachment' : 'inline';

  const headers: Record<string, string> = {
    'Content-Type': record.mimeType,
    'Content-Disposition': `${disposition}; filename="${record.originalName.replace(/"/g, '_')}"`,
    'X-Content-Type-Options': 'nosniff',
  };
  if (forceAttachment) {
    headers['Content-Security-Policy'] = 'sandbox';
  }

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers,
  });
}
