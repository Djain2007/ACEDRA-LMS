import { NextResponse, type NextRequest } from 'next/server';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { sessions } from '@/server/db/schema';
import { requireAuth } from '@/server/auth/rbac';
import { revokeSessionById } from '@/server/auth/session';

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;

  const db = getDb();
  const list = await db
    .select({
      id: sessions.id,
      userAgent: sessions.userAgent,
      ipAddress: sessions.ipAddress,
      expiresAt: sessions.expiresAt,
      createdAt: sessions.createdAt,
    })
    .from(sessions)
    .where(and(eq(sessions.userId, auth.session.userId), isNull(sessions.revokedAt)))
    .orderBy(desc(sessions.createdAt));

  return NextResponse.json({
    sessions: list.map((s) => ({
      ...s,
      isCurrent: s.id === auth.session.sessionId,
    })),
  });
}

export async function DELETE(req: NextRequest) {
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;

  const sessionId = req.nextUrl.searchParams.get('sessionId');
  if (!sessionId) {
    return NextResponse.json({ error: 'sessionId is required' }, { status: 400 });
  }

  await revokeSessionById(sessionId, auth.session.userId);
  return NextResponse.json({ ok: true });
}
