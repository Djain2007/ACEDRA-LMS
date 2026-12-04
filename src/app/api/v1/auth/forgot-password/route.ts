import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { and, eq, isNull } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { ensureMigrated } from '@/server/db/migrate';
import { users, verificationTokens } from '@/server/db/schema';
import { generateOpaqueToken, sha256Hex } from '@/server/auth/crypto';
import { checkRateLimit, getClientIp, verifyCsrf } from '@/server/auth/session';
import { sendMail } from '@/server/email/mailer';

const schema = z.object({ email: z.string().email() });

export async function POST(req: NextRequest) {
  if (!verifyCsrf(req)) {
    return NextResponse.json({ error: 'Invalid origin' }, { status: 403 });
  }
  const ip = getClientIp(req) ?? 'local';
  const rl = checkRateLimit(`forgot:${ip}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded' }, { status: 429 });
  }

  await ensureMigrated();
  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Valid email is required' }, { status: 400 });
  }

  const db = getDb();
  const email = parsed.data.email.toLowerCase().trim();
  const [user] = await db
    .select()
    .from(users)
    .where(and(eq(users.email, email), isNull(users.deletedAt)))
    .limit(1);

  if (user) {
    const rawToken = generateOpaqueToken(32);
    await db.insert(verificationTokens).values({
      userId: user.id,
      tokenHash: sha256Hex(rawToken),
      tokenType: 'password_reset',
      expiresAt: new Date(Date.now() + 2 * 3600 * 1000),
    });

    const baseUrl = process.env.ACEDRA_APP_URL ?? 'http://localhost:3000';
    await sendMail({
      institutionId: user.institutionId,
      to: user.email,
      subject: 'Password reset instructions',
      text: `Reset your password at ${baseUrl}/reset-password?token=${rawToken}. This link expires in 2 hours.`,
    });
  }

  // Never disclose account existence
  return NextResponse.json({
    ok: true,
    message: 'If an account matches that email, password reset instructions have been sent.',
  });
}
