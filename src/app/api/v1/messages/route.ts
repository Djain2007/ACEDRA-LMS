import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { and, asc, desc, eq, isNull } from 'drizzle-orm';
import { getDb } from '@/server/db';
import {
  messages,
  messageThreadParticipants,
  messageThreads,
  notifications,
  users,
} from '@/server/db/schema';
import { requirePermission, resolveTargetInstitutionId } from '@/server/auth/rbac';
import { requireModuleEnabled } from '@/server/modules/registry';

export async function GET(req: NextRequest) {
  const auth = await requirePermission(req, 'messages.send');
  if (!auth.ok) return auth.response;

  const target = resolveTargetInstitutionId(auth.session);
  if (!target.ok) return target.response;

  const modBlocked = await requireModuleEnabled(target.institutionId, 'messaging');
  if (modBlocked) return modBlocked;

  const db = getDb();
  const myMemberships = await db
    .select({ threadId: messageThreadParticipants.threadId })
    .from(messageThreadParticipants)
    .where(eq(messageThreadParticipants.userId, auth.session.userId));

  const threadIds = new Set(myMemberships.map((m) => m.threadId));

  const [allThreads, allParticipants, allMessages, instUsers] = await Promise.all([
    db
      .select()
      .from(messageThreads)
      .where(eq(messageThreads.institutionId, target.institutionId))
      .orderBy(desc(messageThreads.updatedAt)),
    db
      .select({
        threadId: messageThreadParticipants.threadId,
        userId: users.id,
        displayName: users.displayName,
        email: users.email,
      })
      .from(messageThreadParticipants)
      .innerJoin(users, eq(messageThreadParticipants.userId, users.id)),
    db
      .select({
        id: messages.id,
        threadId: messages.threadId,
        senderId: messages.senderId,
        senderName: users.displayName,
        body: messages.body,
        createdAt: messages.createdAt,
      })
      .from(messages)
      .innerJoin(users, eq(messages.senderId, users.id))
      .where(eq(messages.institutionId, target.institutionId))
      .orderBy(asc(messages.createdAt)),
    db
      .select({ id: users.id, displayName: users.displayName, email: users.email })
      .from(users)
      .where(and(eq(users.institutionId, target.institutionId), isNull(users.deletedAt))),
  ]);

  const threads = allThreads
    .filter((t) => threadIds.has(t.id))
    .map((t) => ({
      ...t,
      participants: allParticipants.filter((p) => p.threadId === t.id),
      messages: allMessages.filter((m) => m.threadId === t.id),
    }));

  return NextResponse.json({
    threads,
    directory: instUsers.filter((u) => u.id !== auth.session.userId),
  });
}

const msgSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('new_thread'),
    recipientUserId: z.string().uuid(),
    subject: z.string().min(1).max(160),
    body: z.string().min(1).max(5000),
  }),
  z.object({
    kind: z.literal('reply'),
    threadId: z.string().uuid(),
    body: z.string().min(1).max(5000),
  }),
]);

export async function POST(req: NextRequest) {
  const auth = await requirePermission(req, 'messages.send');
  if (!auth.ok) return auth.response;

  const modBlocked = await requireModuleEnabled(auth.institutionId, 'messaging');
  if (modBlocked) return modBlocked;

  const body = await req.json().catch(() => null);
  const parsed = msgSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: 'Invalid message payload' }, { status: 400 });

  const db = getDb();
  const instId = auth.institutionId!;

  if (parsed.data.kind === 'new_thread') {
    const [recipient] = await db
      .select({ id: users.id, institutionId: users.institutionId })
      .from(users)
      .where(eq(users.id, parsed.data.recipientUserId))
      .limit(1);

    if (!recipient || recipient.institutionId !== instId) {
      return NextResponse.json({ error: 'Recipient not found in institution' }, { status: 404 });
    }

    const [thread] = await db
      .insert(messageThreads)
      .values({ institutionId: instId, subject: parsed.data.subject.trim() })
      .returning();

    await db.insert(messageThreadParticipants).values([
      { threadId: thread!.id, userId: auth.session.userId },
      { threadId: thread!.id, userId: recipient.id },
    ]);

    await db.insert(messages).values({
      institutionId: instId,
      threadId: thread!.id,
      senderId: auth.session.userId,
      body: parsed.data.body.trim(),
    });

    await db.insert(notifications).values({
      institutionId: instId,
      userId: recipient.id,
      category: 'message',
      title: `New message from ${auth.session.displayName}`,
      body: parsed.data.subject.trim(),
      linkUrl: '/learn/messages',
    });

    return NextResponse.json({ threadId: thread!.id }, { status: 201 });
  }

  const [membership] = await db
    .select()
    .from(messageThreadParticipants)
    .where(
      and(
        eq(messageThreadParticipants.threadId, parsed.data.threadId),
        eq(messageThreadParticipants.userId, auth.session.userId),
      ),
    )
    .limit(1);
  if (!membership) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  await db.insert(messages).values({
    institutionId: instId,
    threadId: parsed.data.threadId,
    senderId: auth.session.userId,
    body: parsed.data.body.trim(),
  });
  await db.update(messageThreads).set({ updatedAt: new Date() }).where(eq(messageThreads.id, parsed.data.threadId));

  return NextResponse.json({ ok: true }, { status: 201 });
}
