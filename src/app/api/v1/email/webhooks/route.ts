import crypto from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { emailDeliveryLogs } from '@/server/db/schema';

const webhookSchema = z.object({
  providerMessageId: z.string().min(1),
  status: z.enum(['delivered', 'bounced', 'failed']),
  reason: z.string().max(500).optional(),
});

export async function POST(req: NextRequest) {
  const configuredSecret = process.env.ACEDRA_EMAIL_WEBHOOK_SECRET?.trim();
  const providedSecret = req.headers.get('x-acedra-webhook-secret') ?? '';

  if (!configuredSecret) {
    return NextResponse.json({ error: 'Webhook secret not configured (set ACEDRA_EMAIL_WEBHOOK_SECRET)' }, { status: 503 });
  }

  const a = Buffer.from(providedSecret);
  const b = Buffer.from(configuredSecret);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return NextResponse.json({ error: 'Invalid webhook signature' }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const parsed = webhookSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid webhook payload' }, { status: 400 });
  }

  const db = getDb();
  const [existing] = await db
    .select()
    .from(emailDeliveryLogs)
    .where(eq(emailDeliveryLogs.providerMessageId, parsed.data.providerMessageId))
    .limit(1);

  if (!existing) {
    return NextResponse.json({ error: 'Message ID not found' }, { status: 404 });
  }

  const [updated] = await db
    .update(emailDeliveryLogs)
    .set({
      status: parsed.data.status,
      errorDetails: parsed.data.reason ?? existing.errorDetails,
      updatedAt: new Date(),
    })
    .where(eq(emailDeliveryLogs.id, existing.id))
    .returning();

  return NextResponse.json({ updated: true, status: updated!.status });
}
