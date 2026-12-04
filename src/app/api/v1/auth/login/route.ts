import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { and, eq, isNull } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { ensureMigrated } from '@/server/db/migrate';
import { userMfa, users } from '@/server/db/schema';
import { verifyPassword } from '@/server/auth/password';
import { decryptSecret, verifyTotpCode } from '@/server/auth/crypto';
import {
  buildSessionCookieOptions,
  checkRateLimit,
  createSession,
  getClientIp,
  revokeSessionByToken,
  verifyCsrf,
} from '@/server/auth/session';
import { getInstitutionBySlug, resolveInstitutionForRequest } from '@/server/auth/tenancy';
import { getSettingValue } from '@/server/config/settings';
import { recordAuditLog } from '@/server/audit/logger';

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
  institutionSlug: z.string().optional(),
  totpCode: z.string().optional(),
});

export async function POST(req: NextRequest) {
  if (!verifyCsrf(req)) {
    return NextResponse.json({ error: 'Invalid request origin' }, { status: 403 });
  }

  const ip = getClientIp(req) ?? 'local';
  const rl = checkRateLimit(`login:${ip}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Too many login attempts. Please wait a minute.' }, { status: 429 });
  }

  await ensureMigrated();
  const body = await req.json().catch(() => null);
  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Valid email and password are required' }, { status: 400 });
  }

  const email = parsed.data.email.toLowerCase().trim();
  const db = getDb();

  let targetInstitutionId: string | null = null;
  if (parsed.data.institutionSlug) {
    const bySlug = await getInstitutionBySlug(parsed.data.institutionSlug.trim());
    targetInstitutionId = bySlug?.id ?? (await resolveInstitutionForRequest(req))?.id ?? null;
  }

  const matchingUsers = await db
    .select()
    .from(users)
    .where(and(eq(users.email, email), isNull(users.deletedAt)));

  const candidate =
    (targetInstitutionId
      ? matchingUsers.find((u) => u.institutionId === targetInstitutionId)
      : undefined) ??
    (matchingUsers.length === 1 ? matchingUsers[0] : matchingUsers.find((u) => u.isPlatformUser) ?? matchingUsers[0]);

  if (!candidate || !(await verifyPassword(parsed.data.password, candidate.passwordHash))) {
    return NextResponse.json({ error: 'Invalid email or password' }, { status: 401 });
  }

  if (candidate.status === 'suspended') {
    return NextResponse.json({ error: 'This account is suspended. Contact an administrator.' }, { status: 403 });
  }

  // Check TOTP MFA if enabled
  const [mfa] = await db.select().from(userMfa).where(eq(userMfa.userId, candidate.id)).limit(1);
  if (mfa?.enabled) {
    if (!parsed.data.totpCode) {
      return NextResponse.json(
        { mfaRequired: true, message: 'Enter your 6-digit authenticator code' },
        { status: 202 },
      );
    }
    const secret = decryptSecret(mfa.secretEncrypted);
    if (!verifyTotpCode(secret, parsed.data.totpCode)) {
      return NextResponse.json({ error: 'Invalid MFA verification code', mfaRequired: true }, { status: 401 });
    }
  }

  const ttlHours = candidate.institutionId
    ? await getSettingValue<number>('security.session_ttl_hours', { institutionId: candidate.institutionId }, 72)
    : 72;

  // Rotate any prior session cookie presented on login
  const prevToken = req.cookies.get('acedra_session')?.value;
  if (prevToken) {
    await revokeSessionByToken(prevToken).catch(() => undefined);
  }

  const session = await createSession({
    userId: candidate.id,
    institutionId: candidate.institutionId,
    userAgent: req.headers.get('user-agent'),
    ipAddress: ip,
    ttlHours: Number(ttlHours) || 72,
  });

  await recordAuditLog({
    institutionId: candidate.institutionId,
    actorUserId: candidate.id,
    action: 'auth.login',
    targetType: 'user',
    targetId: candidate.id,
    ipAddress: ip,
  });

  const res = NextResponse.json({
    user: {
      id: candidate.id,
      email: candidate.email,
      displayName: candidate.displayName,
      institutionId: candidate.institutionId,
      isPlatformUser: candidate.isPlatformUser,
    },
  });
  const cookieOpts = buildSessionCookieOptions(session.expiresAt);
  res.cookies.set(cookieOpts.name, session.token, cookieOpts);
  return res;
}
