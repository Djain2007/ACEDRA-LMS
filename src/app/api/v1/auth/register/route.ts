import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { and, eq, isNull } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { ensureMigrated } from '@/server/db/migrate';
import {
  roleAssignments,
  roles,
  userProfiles,
  users,
  verificationTokens,
} from '@/server/db/schema';
import { hashPassword, validatePasswordStrength } from '@/server/auth/password';
import { generateOpaqueToken, sha256Hex } from '@/server/auth/crypto';
import {
  buildSessionCookieOptions,
  checkRateLimit,
  createSession,
  getClientIp,
  verifyCsrf,
} from '@/server/auth/session';
import { resolveInstitutionForRequest } from '@/server/auth/tenancy';
import { getSettingValue } from '@/server/config/settings';
import { sendMail } from '@/server/email/mailer';
import { recordAuditLog } from '@/server/audit/logger';

const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8).max(128),
  displayName: z.string().min(2).max(100),
  firstName: z.string().max(60).optional(),
  lastName: z.string().max(60).optional(),
});

export async function POST(req: NextRequest) {
  if (!verifyCsrf(req)) {
    return NextResponse.json({ error: 'Invalid origin' }, { status: 403 });
  }

  const ip = getClientIp(req) ?? 'local';
  const rl = checkRateLimit(`register:${ip}`, 15, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded' }, { status: 429 });
  }

  await ensureMigrated();
  const institution = await resolveInstitutionForRequest(req);
  if (!institution) {
    return NextResponse.json(
      { error: 'No active institution found. Complete /setup first.' },
      { status: 400 },
    );
  }

  const selfSignupAllowed = await getSettingValue<boolean>(
    'registration.self_signup_enabled',
    { institutionId: institution.id },
    true,
  );
  if (!selfSignupAllowed) {
    return NextResponse.json(
      { error: 'Self-registration is disabled for this institution. Please use an invitation link.' },
      { status: 403 },
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = registerSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid registration fields', details: parsed.error.flatten() }, { status: 400 });
  }

  const pwCheck = validatePasswordStrength(parsed.data.password);
  if (!pwCheck.valid) {
    return NextResponse.json(
      { error: `Password does not meet security requirements: ${pwCheck.errors.join(' ')}` },
      { status: 400 },
    );
  }

  const db = getDb();
  const email = parsed.data.email.toLowerCase().trim();

  const existing = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.institutionId, institution.id), eq(users.email, email), isNull(users.deletedAt)))
    .limit(1);

  if (existing.length > 0) {
    return NextResponse.json({ error: 'An account with this email already exists' }, { status: 409 });
  }

  const passwordHash = await hashPassword(parsed.data.password);
  const [user] = await db
    .insert(users)
    .values({
      institutionId: institution.id,
      email,
      passwordHash,
      displayName: parsed.data.displayName.trim(),
      firstName: parsed.data.firstName?.trim() ?? null,
      lastName: parsed.data.lastName?.trim() ?? null,
      status: 'active',
      emailVerified: false,
    })
    .returning();

  await db.insert(userProfiles).values({
    userId: user!.id,
    institutionId: institution.id,
    timezone: institution.timezone,
    locale: institution.locale,
  });

  // Assign default 'student' role
  const [studentRole] = await db
    .select({ id: roles.id })
    .from(roles)
    .where(and(eq(roles.institutionId, institution.id), eq(roles.key, 'student')))
    .limit(1);

  if (studentRole) {
    await db.insert(roleAssignments).values({
      userId: user!.id,
      roleId: studentRole.id,
      institutionId: institution.id,
      scopeType: 'institution',
      scopeId: institution.id,
    });
  }

  const rawVerifyToken = generateOpaqueToken(24);
  await db.insert(verificationTokens).values({
    userId: user!.id,
    tokenHash: sha256Hex(rawVerifyToken),
    tokenType: 'email_verify',
    expiresAt: new Date(Date.now() + 24 * 3600 * 1000),
  });

  const baseUrl = process.env.ACEDRA_APP_URL ?? 'http://localhost:3000';
  await sendMail({
    institutionId: institution.id,
    to: email,
    subject: `Verify your ${institution.branding.displayName} account`,
    text: `Welcome to ${institution.branding.displayName}. Verify your email: ${baseUrl}/api/v1/auth/verify-email?token=${rawVerifyToken}`,
  });

  await recordAuditLog({
    institutionId: institution.id,
    actorUserId: user!.id,
    action: 'auth.register',
    targetType: 'user',
    targetId: user!.id,
    ipAddress: ip,
  });

  const session = await createSession({
    userId: user!.id,
    institutionId: institution.id,
    userAgent: req.headers.get('user-agent'),
    ipAddress: ip,
  });

  const res = NextResponse.json(
    {
      user: {
        id: user!.id,
        email: user!.email,
        displayName: user!.displayName,
        institutionId: user!.institutionId,
      },
    },
    { status: 201 },
  );
  const cookieOpts = buildSessionCookieOptions(session.expiresAt);
  res.cookies.set(cookieOpts.name, session.token, cookieOpts);
  return res;
}
