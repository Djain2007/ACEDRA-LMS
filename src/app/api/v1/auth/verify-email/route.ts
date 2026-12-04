import { NextResponse, type NextRequest } from 'next/server';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { ensureMigrated } from '@/server/db/migrate';
import { users, verificationTokens } from '@/server/db/schema';
import { sha256Hex } from '@/server/auth/crypto';

export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get('token');
  if (!token) {
    return NextResponse.json({ error: 'Verification token is required' }, { status: 400 });
  }

  await ensureMigrated();
  const db = getDb();
  const tokenHash = sha256Hex(token);

  const [row] = await db
    .select()
    .from(verificationTokens)
    .where(
      and(
        eq(verificationTokens.tokenHash, tokenHash),
        eq(verificationTokens.tokenType, 'email_verify'),
        isNull(verificationTokens.usedAt),
        gt(verificationTokens.expiresAt, new Date()),
      ),
    )
    .limit(1);

  if (!row) {
    return NextResponse.json({ error: 'Invalid or expired verification token' }, { status: 400 });
  }

  await db.update(users).set({ emailVerified: true, updatedAt: new Date() }).where(eq(users.id, row.userId));
  await db.update(verificationTokens).set({ usedAt: new Date() }).where(eq(verificationTokens.id, row.id));

  return NextResponse.json({ ok: true, message: 'Email verified successfully' });
}
