import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { ensureMigrated } from '@/server/db/migrate';
import { users, verificationTokens } from '@/server/db/schema';
import { sha256Hex } from '@/server/auth/crypto';
import { hashPassword, validatePasswordStrength } from '@/server/auth/password';
import { revokeAllUserSessions, verifyCsrf } from '@/server/auth/session';
import { recordAuditLog } from '@/server/audit/logger';

const resetSchema = z.object({
  token: z.string().min(10),
  newPassword: z.string().min(8).max(128),
});

export async function POST(req: NextRequest) {
  if (!verifyCsrf(req)) {
    return NextResponse.json({ error: 'Invalid origin' }, { status: 403 });
  }

  await ensureMigrated();
  const body = await req.json().catch(() => null);
  const parsed = resetSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Valid token and password (8+ chars) are required' }, { status: 400 });
  }

  const pwCheck = validatePasswordStrength(parsed.data.newPassword);
  if (!pwCheck.valid) {
    return NextResponse.json(
      { error: `Password does not meet security requirements: ${pwCheck.errors.join(' ')}` },
      { status: 400 },
    );
  }

  const db = getDb();
  const tokenHash = sha256Hex(parsed.data.token);
  const [tokenRow] = await db
    .select()
    .from(verificationTokens)
    .where(
      and(
        eq(verificationTokens.tokenHash, tokenHash),
        eq(verificationTokens.tokenType, 'password_reset'),
        isNull(verificationTokens.usedAt),
        gt(verificationTokens.expiresAt, new Date()),
      ),
    )
    .limit(1);

  if (!tokenRow) {
    return NextResponse.json({ error: 'Reset token is invalid or expired' }, { status: 400 });
  }

  const newHash = await hashPassword(parsed.data.newPassword);
  await db
    .update(users)
    .set({ passwordHash: newHash, updatedAt: new Date() })
    .where(eq(users.id, tokenRow.userId));

  await db
    .update(verificationTokens)
    .set({ usedAt: new Date() })
    .where(eq(verificationTokens.id, tokenRow.id));

  await revokeAllUserSessions(tokenRow.userId);

  const [userRow] = await db.select({ institutionId: users.institutionId }).from(users).where(eq(users.id, tokenRow.userId)).limit(1);
  await recordAuditLog({
    institutionId: userRow?.institutionId ?? null,
    actorUserId: tokenRow.userId,
    action: 'auth.password_reset',
    targetType: 'user',
    targetId: tokenRow.userId,
  });

  return NextResponse.json({ ok: true });
}
