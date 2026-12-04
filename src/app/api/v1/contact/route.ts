import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { checkRateLimit, getClientIp, verifyCsrf } from '@/server/auth/session';
import { resolveInstitutionForRequest } from '@/server/auth/tenancy';
import { recordAuditLog } from '@/server/audit/logger';
import { sendMail } from '@/server/email/mailer';
import { escapeHtml } from '@/server/email/templates';

const contactSchema = z.object({
  name: z.string().trim().min(2, 'Full name is required').max(120),
  email: z.string().trim().email('Valid email address is required').max(200),
  subject: z.string().trim().min(2).max(160).optional(),
  message: z.string().trim().min(10, 'Please enter at least 10 characters').max(4000),
});

export async function GET(req: NextRequest) {
  const inst = await resolveInstitutionForRequest(req);
  if (!inst) {
    return NextResponse.json({
      institutionName: 'Acedra LMS',
      officialEmail: null,
      contactInfo: null,
      websiteUrl: null,
    });
  }
  return NextResponse.json({
    institutionName: inst.branding.displayName || inst.name,
    officialEmail: inst.officialEmail,
    contactInfo: inst.contactInfo ?? null,
    websiteUrl: inst.websiteUrl,
  });
}

export async function POST(req: NextRequest) {
  if (!verifyCsrf(req)) {
    return NextResponse.json({ error: 'Invalid origin' }, { status: 403 });
  }

  const ip = getClientIp(req) ?? 'unknown';
  const limit = checkRateLimit(`contact:${ip}`, 10, 60_000);
  if (!limit.allowed) {
    return NextResponse.json({ error: 'Too many inquiries submitted. Please wait a minute and try again.' }, { status: 429 });
  }

  const body = await req.json().catch(() => null);
  const parsed = contactSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid inquiry payload', details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const inst = await resolveInstitutionForRequest(req);
  const { name, email, subject, message } = parsed.data;
  const inquirySubject = subject?.trim() || 'General Inquiry';

  if (inst) {
    await recordAuditLog({
      institutionId: inst.id,
      actorUserId: null,
      action: 'public.contact_inquiry',
      targetType: 'institution',
      targetId: inst.id,
      ipAddress: ip === 'unknown' ? null : ip,
      metadata: {
        senderName: name,
        senderEmail: email,
        subject: inquirySubject,
        messageLength: message.length,
      },
    });

    if (inst.officialEmail) {
      await sendMail({
        institutionId: inst.id,
        to: inst.officialEmail,
        subject: `[${inst.branding.displayName || inst.name}] ${inquirySubject}`,
        text: `From: ${name} <${email}>\n\n${message}`,
        html: `<p><strong>From:</strong> ${escapeHtml(name)} &lt;${escapeHtml(email)}&gt;</p><p><strong>Subject:</strong> ${escapeHtml(inquirySubject)}</p><p>${escapeHtml(message).replace(/\n/g, '<br/>')}</p>`,
      }).catch(() => {
        // Non-fatal if SMTP is not yet configured; audit log still preserves the inquiry
      });
    }
  }

  return NextResponse.json(
    {
      received: true,
      message: 'Your inquiry has been recorded for the administration team.',
    },
    { status: 201 },
  );
}
