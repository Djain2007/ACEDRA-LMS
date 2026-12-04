import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { desc, eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { emailDeliveryLogs } from '@/server/db/schema';
import { requirePermission, resolveTargetInstitutionId } from '@/server/auth/rbac';
import { verifyCsrf } from '@/server/auth/session';
import { requireModuleEnabled } from '@/server/modules/registry';
import { retryEmailDelivery } from '@/server/email/dispatcher';
import { processPendingJobs } from '@/server/jobs/queue';

export async function GET(req: NextRequest) {
  const auth = await requirePermission(req, 'settings.manage');
  if (!auth.ok) return auth.response;

  const target = resolveTargetInstitutionId(auth.session);
  if (!target.ok) return target.response;

  const blocked = await requireModuleEnabled(target.institutionId, 'email_notifications');
  if (blocked) return blocked;

  const statusFilter = req.nextUrl.searchParams.get('status');
  const eventFilter = req.nextUrl.searchParams.get('eventKey');
  const limit = Math.min(200, Math.max(1, Number(req.nextUrl.searchParams.get('limit') ?? '50') || 50));
  const offset = Math.max(0, Number(req.nextUrl.searchParams.get('offset') ?? '0') || 0);

  const db = getDb();
  const rows = await db
    .select()
    .from(emailDeliveryLogs)
    .where(eq(emailDeliveryLogs.institutionId, target.institutionId))
    .orderBy(desc(emailDeliveryLogs.createdAt));

  const filtered = rows.filter((r) => {
    if (statusFilter && r.status !== statusFilter) return false;
    if (eventFilter && !r.eventKey.includes(eventFilter)) return false;
    return true;
  });

  const paged = filtered.slice(offset, offset + limit).map((r) => ({
    id: r.id,
    eventKey: r.eventKey,
    recipientEmail: r.recipientEmail,
    subject: r.subject,
    status: r.status,
    attemptCount: r.attemptCount,
    providerMessageId: r.providerMessageId,
    errorDetails: r.errorDetails,
    sentAt: r.sentAt,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  }));

  const stats = {
    total: rows.length,
    sent: rows.filter((r) => r.status === 'sent').length,
    queued: rows.filter((r) => r.status === 'queued' || r.status === 'retrying').length,
    failed: rows.filter((r) => r.status === 'failed' || r.status === 'bounced').length,
  };

  return NextResponse.json({
    logs: paged,
    stats,
    pagination: {
      total: filtered.length,
      limit,
      offset,
      hasMore: offset + limit < filtered.length,
    },
  });
}

const logActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('retry'),
    logId: z.string().uuid(),
  }),
  z.object({
    action: z.literal('process_queue'),
  }),
]);

export async function POST(req: NextRequest) {
  if (!verifyCsrf(req)) {
    return NextResponse.json({ error: 'Invalid origin' }, { status: 403 });
  }

  const auth = await requirePermission(req, 'settings.manage');
  if (!auth.ok) return auth.response;

  const target = resolveTargetInstitutionId(auth.session);
  if (!target.ok) return target.response;

  const blocked = await requireModuleEnabled(target.institutionId, 'email_notifications');
  if (blocked) return blocked;

  const body = await req.json().catch(() => null);
  const parsed = logActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid delivery action' }, { status: 400 });
  }

  if (parsed.data.action === 'process_queue') {
    const queueResult = await processPendingJobs(25);
    return NextResponse.json({ ok: true, ...queueResult });
  }

  const updated = await retryEmailDelivery(target.institutionId, parsed.data.logId);
  if (!updated) {
    return NextResponse.json({ error: 'Delivery log not found' }, { status: 404 });
  }

  return NextResponse.json({ ok: true, log: updated });
}
