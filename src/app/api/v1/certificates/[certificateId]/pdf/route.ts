import { NextResponse, type NextRequest } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import {
  brandingConfigs,
  certificateTemplates,
  institutions,
  issuedCertificates,
} from '@/server/db/schema';
import { requireAuth, requirePermission, resolveTargetInstitutionId } from '@/server/auth/rbac';
import { requireModuleEnabled } from '@/server/modules/registry';
import { generateCertificatePdf } from '@/server/certificates/pdf-generator';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ certificateId: string }> },
) {
  const { certificateId } = await context.params;
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;

  const target = resolveTargetInstitutionId(auth.session);
  if (!target.ok) return target.response;

  const blocked = await requireModuleEnabled(target.institutionId, 'certificates');
  if (blocked) return blocked;

  const db = getDb();
  const origin = req.nextUrl.origin || 'http://localhost:3000';

  if (certificateId === 'preview') {
    const canManage = await requirePermission(req, 'certificates.manage', { institutionId: target.institutionId });
    if (!canManage.ok) return canManage.response;

    const templateId = req.nextUrl.searchParams.get('templateId');
    const [inst, branding, tpl] = await Promise.all([
      db.select({ name: institutions.name }).from(institutions).where(eq(institutions.id, target.institutionId)).limit(1),
      db.select().from(brandingConfigs).where(eq(brandingConfigs.institutionId, target.institutionId)).limit(1),
      templateId
        ? db
            .select()
            .from(certificateTemplates)
            .where(and(eq(certificateTemplates.id, templateId), eq(certificateTemplates.institutionId, target.institutionId)))
            .limit(1)
        : db
            .select()
            .from(certificateTemplates)
            .where(eq(certificateTemplates.institutionId, target.institutionId))
            .limit(1),
    ]);

    const t = tpl[0];
    const pdfBuffer = generateCertificatePdf({
      institutionName: branding[0]?.displayName ?? inst[0]?.name ?? 'Organization',
      recipientName: 'Recipient Name (Preview)',
      courseTitle: 'Sample Course Title',
      titleText: t?.titleText ?? 'Certificate of Completion',
      subtitleText: t?.subtitleText ?? 'This certifies that',
      bodyText: 'has successfully completed all course requirements.',
      signatoryName: t?.signatoryName ?? 'Program Leadership',
      signatoryTitle: t?.signatoryTitle ?? (inst[0]?.name ?? 'Program Administration'),
      sealText: t?.sealText ?? 'OFFICIAL SEAL',
      verificationCode: 'ACD-PREVIEW-0000',
      certificateNumber: 'CERT-PREVIEW',
      issuedDate: new Date().toISOString().slice(0, 10),
      verificationUrl: `${origin}/verify/ACD-PREVIEW-0000`,
      primaryColor: branding[0]?.primaryColor ?? '#172B4D',
      accentColor: t?.accentColor ?? branding[0]?.accentColor ?? '#2563EB',
      pageSize: t?.pageSize ?? 'A4',
      orientation: t?.orientation ?? 'landscape',
    });

    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': 'inline; filename="certificate-preview.pdf"',
      },
    });
  }

  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(certificateId)) {
    return NextResponse.json({ error: 'Invalid certificate identifier' }, { status: 400 });
  }

  const [cert] = await db
    .select()
    .from(issuedCertificates)
    .where(and(eq(issuedCertificates.id, certificateId), eq(issuedCertificates.institutionId, target.institutionId)))
    .limit(1);

  if (!cert) {
    return NextResponse.json({ error: 'Certificate not found' }, { status: 404 });
  }

  const isOwner = cert.userId === auth.session.userId;
  if (!isOwner) {
    const canManage = await requirePermission(req, 'certificates.manage', { institutionId: target.institutionId });
    const canIssue = canManage.ok
      ? canManage
      : await requirePermission(req, 'certificates.issue', { institutionId: target.institutionId });
    if (!canIssue.ok) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
  }

  const [inst, branding, tpl] = await Promise.all([
    db.select({ name: institutions.name }).from(institutions).where(eq(institutions.id, target.institutionId)).limit(1),
    db.select().from(brandingConfigs).where(eq(brandingConfigs.institutionId, target.institutionId)).limit(1),
    cert.templateId
      ? db.select().from(certificateTemplates).where(eq(certificateTemplates.id, cert.templateId)).limit(1)
      : db.select().from(certificateTemplates).where(eq(certificateTemplates.institutionId, target.institutionId)).limit(1),
  ]);

  const t = tpl[0];
  const issuedDate = new Date(cert.issuedAt).toISOString().slice(0, 10);
  const rawBody = (t?.bodyTemplate ?? 'has successfully completed {{courseTitle}} on {{issuedDate}}.')
    .replace(/\{\{courseTitle\}\}|\{\{course_name\}\}/g, cert.courseTitle)
    .replace(/\{\{issuedDate\}\}|\{\{issue_date\}\}/g, issuedDate)
    .replace(/\{\{studentName\}\}/g, cert.recipientName);

  const pdfBuffer = generateCertificatePdf({
    institutionName: branding[0]?.displayName ?? inst[0]?.name ?? 'Acedra Institution',
    recipientName: cert.recipientName,
    courseTitle: cert.courseTitle,
    titleText: t?.titleText ?? 'Certificate of Completion',
    subtitleText: t?.subtitleText ?? 'This certifies that',
    bodyText: rawBody,
    signatoryName: t?.signatoryName ?? 'Academic Leadership',
    signatoryTitle: t?.signatoryTitle ?? (inst[0]?.name ?? 'Registrar'),
    sealText: t?.sealText ?? 'VERIFIED CREDENTIAL',
    verificationCode: cert.verificationCode,
    certificateNumber: cert.certificateNumber,
    issuedDate,
    expiresDate: cert.expiresAt ? new Date(cert.expiresAt).toISOString().slice(0, 10) : null,
    verificationUrl: `${origin}/verify/${cert.verificationCode}`,
    primaryColor: branding[0]?.primaryColor ?? '#172B4D',
    accentColor: t?.accentColor ?? branding[0]?.accentColor ?? '#2563EB',
    pageSize: t?.pageSize ?? 'A4',
    orientation: t?.orientation ?? 'landscape',
    status: cert.status,
  });

  return new NextResponse(new Uint8Array(pdfBuffer), {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="certificate-${cert.verificationCode}.pdf"`,
      'Cache-Control': 'private, no-store',
    },
  });
}
