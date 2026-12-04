import { NextResponse, type NextRequest } from 'next/server';
import { eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { ensureMigrated } from '@/server/db/migrate';
import { certificateVerificationLogs, institutions, issuedCertificates } from '@/server/db/schema';
import { checkRateLimit, getClientIp } from '@/server/auth/session';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ code: string }> },
) {
  const { code } = await context.params;
  const ip = getClientIp(req);
  const rl = checkRateLimit(`cert_verify:${ip}`, 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { valid: false, error: 'Too many verification requests. Please wait a moment.' },
      { status: 429 },
    );
  }

  await ensureMigrated();
  const db = getDb();
  const cleanCode = code.trim().toUpperCase();

  const [row] = await db
    .select({
      certificate: issuedCertificates,
      institutionName: institutions.name,
    })
    .from(issuedCertificates)
    .innerJoin(institutions, eq(issuedCertificates.institutionId, institutions.id))
    .where(eq(issuedCertificates.verificationCode, cleanCode))
    .limit(1);

  if (!row) {
    await db
      .insert(certificateVerificationLogs)
      .values({
        certificateId: null,
        verificationCode: cleanCode,
        resultStatus: 'not_found',
        ipAddress: ip,
      })
      .catch(() => undefined);

    return NextResponse.json({ valid: false, status: 'not_found', error: 'Certificate ID not found' }, { status: 404 });
  }

  const isExpired = Boolean(row.certificate.expiresAt && new Date(row.certificate.expiresAt).getTime() <= Date.now());
  const effectiveStatus =
    row.certificate.status === 'revoked' ? 'revoked' : isExpired ? 'expired' : 'valid';

  await db
    .insert(certificateVerificationLogs)
    .values({
      certificateId: row.certificate.id,
      verificationCode: cleanCode,
      resultStatus: effectiveStatus,
      ipAddress: ip,
    })
    .catch(() => undefined);

  return NextResponse.json({
    valid: effectiveStatus === 'valid',
    status: effectiveStatus,
    verificationCode: row.certificate.verificationCode,
    certificateNumber: row.certificate.certificateNumber,
    recipientName: row.certificate.recipientName,
    courseTitle: row.certificate.courseTitle,
    programName: row.certificate.programName,
    institutionName: row.institutionName,
    issuedAt: row.certificate.issuedAt,
    expiresAt: row.certificate.expiresAt,
    revokedAt: row.certificate.revokedAt,
    revokedReason: row.certificate.revokedReason,
  });
}
