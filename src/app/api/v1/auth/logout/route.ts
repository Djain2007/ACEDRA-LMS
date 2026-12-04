import { NextResponse, type NextRequest } from 'next/server';
import {
  SESSION_COOKIE_NAME,
  getRequestSession,
  revokeSessionByToken,
  verifyCsrf,
} from '@/server/auth/session';
import { recordAuditLog } from '@/server/audit/logger';

export async function POST(req: NextRequest) {
  if (!verifyCsrf(req)) {
    return NextResponse.json({ error: 'Invalid request origin' }, { status: 403 });
  }
  const token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = await getRequestSession(req);
  if (token) {
    await revokeSessionByToken(token);
  }
  if (session) {
    await recordAuditLog({
      institutionId: session.institutionId,
      actorUserId: session.userId,
      action: 'auth.logout',
      targetType: 'session',
      targetId: session.sessionId,
    });
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(SESSION_COOKIE_NAME);
  return res;
}
