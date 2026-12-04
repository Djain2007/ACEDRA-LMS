import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { userMfa } from '@/server/db/schema';
import { requireAuth } from '@/server/auth/rbac';
import {
  buildOtpAuthUri,
  decryptSecret,
  encryptSecret,
  generateTotpSecret,
  verifyTotpCode,
} from '@/server/auth/crypto';
import { resolveInstitutionForRequest } from '@/server/auth/tenancy';
import { recordAuditLog } from '@/server/audit/logger';

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;

  const db = getDb();
  const [mfa] = await db.select().from(userMfa).where(eq(userMfa.userId, auth.session.userId)).limit(1);

  return NextResponse.json({
    enabled: mfa?.enabled ?? false,
    verifiedAt: mfa?.verifiedAt ?? null,
  });
}

const mfaActionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('enroll'), currentCode: z.string().regex(/^\d{6}$/).optional() }),
  z.object({ action: z.literal('verify'), code: z.string().regex(/^\d{6}$/) }),
  z.object({ action: z.literal('disable'), code: z.string().regex(/^\d{6}$/) }),
]);

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;

  const body = await req.json().catch(() => null);
  const parsed = mfaActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid MFA request' }, { status: 400 });
  }

  const db = getDb();
  const inst = await resolveInstitutionForRequest(req, auth.session);
  const issuer = inst?.branding.displayName ?? 'Acedra LMS';

  if (parsed.data.action === 'enroll') {
    const existing = await db
      .select({ userId: userMfa.userId, enabled: userMfa.enabled, secretEncrypted: userMfa.secretEncrypted })
      .from(userMfa)
      .where(eq(userMfa.userId, auth.session.userId))
      .limit(1);

    if (existing[0]?.enabled) {
      if (!parsed.data.currentCode || !verifyTotpCode(decryptSecret(existing[0].secretEncrypted), parsed.data.currentCode)) {
        return NextResponse.json(
          { error: 'Current 6-digit MFA code is required to reconfigure active MFA' },
          { status: 400 },
        );
      }
    }

    const secret = generateTotpSecret();
    const secretEncrypted = encryptSecret(secret);
    if (existing[0]) {
      await db
        .update(userMfa)
        .set({ secretEncrypted, enabled: false, updatedAt: new Date() })
        .where(eq(userMfa.userId, auth.session.userId));
    } else {
      await db.insert(userMfa).values({
        userId: auth.session.userId,
        secretEncrypted,
        enabled: false,
      });
    }
    return NextResponse.json({
      secret,
      otpAuthUri: buildOtpAuthUri(auth.session.email, issuer, secret),
    });
  }

  const [mfa] = await db.select().from(userMfa).where(eq(userMfa.userId, auth.session.userId)).limit(1);
  if (!mfa) {
    return NextResponse.json({ error: 'MFA enrollment has not been started' }, { status: 400 });
  }

  const secret = decryptSecret(mfa.secretEncrypted);
  if (!verifyTotpCode(secret, parsed.data.code)) {
    return NextResponse.json({ error: 'Invalid 6-digit verification code' }, { status: 400 });
  }

  if (parsed.data.action === 'verify') {
    await db
      .update(userMfa)
      .set({ enabled: true, verifiedAt: new Date(), updatedAt: new Date() })
      .where(eq(userMfa.userId, auth.session.userId));

    await recordAuditLog({
      institutionId: auth.session.institutionId,
      actorUserId: auth.session.userId,
      action: 'auth.mfa_enabled',
      targetType: 'user',
      targetId: auth.session.userId,
    });
    return NextResponse.json({ enabled: true });
  }

  await db
    .update(userMfa)
    .set({ enabled: false, updatedAt: new Date() })
    .where(eq(userMfa.userId, auth.session.userId));

  await recordAuditLog({
    institutionId: auth.session.institutionId,
    actorUserId: auth.session.userId,
    action: 'auth.mfa_disabled',
    targetType: 'user',
    targetId: auth.session.userId,
  });
  return NextResponse.json({ enabled: false });
}
