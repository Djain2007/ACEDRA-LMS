import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { brandingConfigs, institutions } from '@/server/db/schema';
import { requirePermission, resolveTargetInstitutionId } from '@/server/auth/rbac';
import { invalidateInstitutionCache, resolveInstitutionForRequest } from '@/server/auth/tenancy';
import { getRequestSession } from '@/server/auth/session';
import { isValidHexColor, sanitizeCustomCss } from '@/lib/color';
import { validateSafeExternalUrl } from '@/server/security/sanitize';
import { recordAuditLog } from '@/server/audit/logger';

export async function GET(req: NextRequest) {
  const session = await getRequestSession(req);
  const requestedInst = req.nextUrl.searchParams.get('institutionId');
  if (requestedInst && session) {
    const auth = await requirePermission(req, 'branding.manage', { institutionId: requestedInst });
    if (!auth.ok) return auth.response;
  }

  const inst = await resolveInstitutionForRequest(req, session);
  if (!inst) {
    return NextResponse.json({ branding: null });
  }
  return NextResponse.json({ institution: { id: inst.id, name: inst.name, slug: inst.slug }, branding: inst.branding });
}

const brandingSchema = z.object({
  institutionId: z.string().uuid().optional(),
  displayName: z.string().min(2).max(120).optional(),
  tagline: z.string().max(200).nullable().optional(),
  logoUrl: z.string().max(500).nullable().optional(),
  darkLogoUrl: z.string().max(500).nullable().optional(),
  faviconUrl: z.string().max(500).nullable().optional(),
  primaryColor: z.string().refine(isValidHexColor, 'Invalid hex color').optional(),
  secondaryColor: z.string().refine(isValidHexColor, 'Invalid hex color').optional(),
  accentColor: z.string().refine(isValidHexColor, 'Invalid hex color').optional(),
  backgroundColor: z.string().refine(isValidHexColor, 'Invalid hex color').optional(),
  fontFamily: z.string().max(80).optional(),
  loginTitle: z.string().max(120).nullable().optional(),
  loginSubtitle: z.string().max(240).nullable().optional(),
  homepageHeadline: z.string().max(160).nullable().optional(),
  homepageSubtitle: z.string().max(320).nullable().optional(),
  footerText: z.string().max(240).nullable().optional(),
  customCss: z.string().max(16000).nullable().optional(),
});

export async function PUT(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const parsed = brandingSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid branding configuration', details: parsed.error.flatten() }, { status: 400 });
  }

  const auth = await requirePermission(req, 'branding.manage', {
    institutionId: parsed.data.institutionId ?? undefined,
  });
  if (!auth.ok) return auth.response;

  const target = resolveTargetInstitutionId(auth.session, parsed.data.institutionId);
  if (!target.ok) return target.response;

  const db = getDb();
  for (const [label, urlVal] of [
    ['logoUrl', parsed.data.logoUrl],
    ['darkLogoUrl', parsed.data.darkLogoUrl],
    ['faviconUrl', parsed.data.faviconUrl],
  ] as const) {
    if (urlVal) {
      const urlCheck = validateSafeExternalUrl(urlVal, { allowRelative: true });
      if (!urlCheck.valid) {
        return NextResponse.json({ error: `Invalid ${label}: ${urlCheck.reason}` }, { status: 400 });
      }
    }
  }
  const safeCss = parsed.data.customCss !== undefined ? sanitizeCustomCss(parsed.data.customCss ?? '') : undefined;

  if (parsed.data.displayName) {
    await db
      .update(institutions)
      .set({ name: parsed.data.displayName.trim(), updatedAt: new Date() })
      .where(eq(institutions.id, target.institutionId));
  }

  const existing = await db
    .select({ id: brandingConfigs.id })
    .from(brandingConfigs)
    .where(eq(brandingConfigs.institutionId, target.institutionId))
    .limit(1);

  const updates = {
    ...(parsed.data.displayName ? { displayName: parsed.data.displayName.trim() } : {}),
    ...(parsed.data.tagline !== undefined ? { tagline: parsed.data.tagline } : {}),
    ...(parsed.data.logoUrl !== undefined ? { logoUrl: parsed.data.logoUrl } : {}),
    ...(parsed.data.darkLogoUrl !== undefined ? { darkLogoUrl: parsed.data.darkLogoUrl } : {}),
    ...(parsed.data.faviconUrl !== undefined ? { faviconUrl: parsed.data.faviconUrl } : {}),
    ...(parsed.data.primaryColor ? { primaryColor: parsed.data.primaryColor.toUpperCase() } : {}),
    ...(parsed.data.secondaryColor ? { secondaryColor: parsed.data.secondaryColor.toUpperCase() } : {}),
    ...(parsed.data.accentColor ? { accentColor: parsed.data.accentColor.toUpperCase() } : {}),
    ...(parsed.data.backgroundColor ? { backgroundColor: parsed.data.backgroundColor.toUpperCase() } : {}),
    ...(parsed.data.fontFamily ? { fontFamily: parsed.data.fontFamily } : {}),
    ...(parsed.data.loginTitle !== undefined ? { loginTitle: parsed.data.loginTitle } : {}),
    ...(parsed.data.loginSubtitle !== undefined ? { loginSubtitle: parsed.data.loginSubtitle } : {}),
    ...(parsed.data.homepageHeadline !== undefined ? { homepageHeadline: parsed.data.homepageHeadline } : {}),
    ...(parsed.data.homepageSubtitle !== undefined ? { homepageSubtitle: parsed.data.homepageSubtitle } : {}),
    ...(parsed.data.footerText !== undefined ? { footerText: parsed.data.footerText } : {}),
    ...(safeCss !== undefined ? { customCss: safeCss } : {}),
    updatedAt: new Date(),
  };

  if (existing[0]) {
    await db.update(brandingConfigs).set(updates).where(eq(brandingConfigs.institutionId, target.institutionId));
  } else {
    await db.insert(brandingConfigs).values({
      institutionId: target.institutionId,
      displayName: parsed.data.displayName?.trim() ?? 'Institution',
      ...updates,
    });
  }

  invalidateInstitutionCache(target.institutionId);

  await recordAuditLog({
    institutionId: target.institutionId,
    actorUserId: auth.session.userId,
    action: 'branding.updated',
    targetType: 'branding',
    targetId: target.institutionId,
  });

  return NextResponse.json({ ok: true });
}
