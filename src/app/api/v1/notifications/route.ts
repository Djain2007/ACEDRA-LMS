import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { and, desc, eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { notificationPreferences, notifications } from '@/server/db/schema';
import { requireAuth } from '@/server/auth/rbac';

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;

  const db = getDb();
  const [list, prefs] = await Promise.all([
    db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, auth.session.userId))
      .orderBy(desc(notifications.createdAt))
      .limit(50),
    db
      .select()
      .from(notificationPreferences)
      .where(eq(notificationPreferences.userId, auth.session.userId))
      .limit(1),
  ]);

  return NextResponse.json({
    notifications: list,
    preferences: prefs[0] ?? { emailEnabled: true, inAppEnabled: true, categoriesJson: {} },
  });
}

const patchSchema = z.object({
  notificationId: z.string().uuid().optional(),
  markAllRead: z.boolean().optional(),
  emailEnabled: z.boolean().optional(),
  inAppEnabled: z.boolean().optional(),
});

export async function PATCH(req: NextRequest) {
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;

  const body = await req.json().catch(() => null);
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: 'Invalid notification update' }, { status: 400 });

  const db = getDb();
  if (parsed.data.markAllRead) {
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(eq(notifications.userId, auth.session.userId));
  } else if (parsed.data.notificationId) {
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(and(eq(notifications.id, parsed.data.notificationId), eq(notifications.userId, auth.session.userId)));
  }

  if (parsed.data.emailEnabled !== undefined || parsed.data.inAppEnabled !== undefined) {
    const existing = await db
      .select()
      .from(notificationPreferences)
      .where(eq(notificationPreferences.userId, auth.session.userId))
      .limit(1);
    if (existing[0]) {
      await db
        .update(notificationPreferences)
        .set({
          emailEnabled: parsed.data.emailEnabled ?? existing[0].emailEnabled,
          inAppEnabled: parsed.data.inAppEnabled ?? existing[0].inAppEnabled,
          updatedAt: new Date(),
        })
        .where(eq(notificationPreferences.userId, auth.session.userId));
    } else {
      await db.insert(notificationPreferences).values({
        userId: auth.session.userId,
        emailEnabled: parsed.data.emailEnabled ?? true,
        inAppEnabled: parsed.data.inAppEnabled ?? true,
      });
    }
  }

  return NextResponse.json({ ok: true });
}
