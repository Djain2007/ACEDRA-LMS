import type { NextRequest } from 'next/server';
import { and, asc, eq, isNull } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { ensureMigrated } from '@/server/db/migrate';
import { brandingConfigs, installationConfig, institutions } from '@/server/db/schema';
import { cacheGet, cacheInvalidatePrefix, cacheSet } from '@/server/cache';
import type { SessionContext } from './session';

export function getEnvAcedraMode(): 'single' | 'multi' {
  return process.env.ACEDRA_MODE === 'multi' ? 'multi' : 'single';
}

export function getAcedraMode(): 'single' | 'multi' {
  return getEnvAcedraMode();
}

export async function getPersistedInstallationState(): Promise<{
  initialized: boolean;
  deploymentMode: 'single' | 'multi';
  primaryInstitutionId: string | null;
  isDemoSeeded: boolean;
  demoSeedTag: string | null;
}> {
  await ensureMigrated();
  const cached = cacheGet<{
    initialized: boolean;
    deploymentMode: 'single' | 'multi';
    primaryInstitutionId: string | null;
    isDemoSeeded: boolean;
    demoSeedTag: string | null;
  }>('install:state');
  if (cached) return cached;

  const db = getDb();
  const [cfg] = await db.select().from(installationConfig).where(eq(installationConfig.id, 'singleton')).limit(1);
  const instList = await db
    .select({ id: institutions.id, isDemoData: institutions.isDemoData, demoSeedTag: institutions.demoSeedTag })
    .from(institutions)
    .where(isNull(institutions.deletedAt))
    .orderBy(asc(institutions.createdAt));

  const initialized = instList.length > 0;
  const mode: 'single' | 'multi' =
    cfg?.deploymentMode === 'multi'
      ? 'multi'
      : cfg?.deploymentMode === 'single'
        ? 'single'
        : instList.length > 1
          ? 'multi'
          : getEnvAcedraMode();

  const state = {
    initialized,
    deploymentMode: mode,
    primaryInstitutionId: cfg?.primaryInstitutionId ?? instList[0]?.id ?? null,
    isDemoSeeded: Boolean(cfg?.isDemoSeeded || instList.some((i) => i.isDemoData)),
    demoSeedTag: cfg?.demoSeedTag ?? instList.find((i) => i.demoSeedTag)?.demoSeedTag ?? null,
  };
  cacheSet('install:state', state, 15_000);
  return state;
}

export function invalidateInstallationCache(): void {
  cacheInvalidatePrefix('install:');
}

export function invalidateInstitutionCache(institutionId?: string): void {
  if (institutionId) {
    cacheInvalidatePrefix(`inst:${institutionId}`);
  } else {
    cacheInvalidatePrefix('inst:');
  }
}

export interface ResolvedInstitution {
  id: string;
  slug: string;
  name: string;
  shortName: string | null;
  institutionType: string;
  websiteUrl: string | null;
  officialEmail: string | null;
  contactInfo: string | null;
  country: string | null;
  currency: string;
  dateFormat: string;
  status: string;
  timezone: string;
  locale: string;
  maintenanceMode: boolean;
  isDemoData: boolean;
  branding: {
    displayName: string;
    tagline: string | null;
    logoUrl: string | null;
    darkLogoUrl: string | null;
    faviconUrl: string | null;
    primaryColor: string;
    secondaryColor: string;
    accentColor: string;
    backgroundColor: string;
    fontFamily: string;
    footerText: string | null;
    customCss: string | null;
    loginTitle: string | null;
    loginSubtitle: string | null;
    homepageHeadline: string | null;
    homepageSubtitle: string | null;
  };
}

function mapInstitutionWithBranding(
  inst: typeof institutions.$inferSelect,
  brand?: typeof brandingConfigs.$inferSelect | null,
): ResolvedInstitution {
  return {
    id: inst.id,
    slug: inst.slug,
    name: inst.name,
    shortName: inst.shortName ?? null,
    institutionType: inst.institutionType,
    websiteUrl: inst.websiteUrl ?? null,
    officialEmail: inst.officialEmail ?? null,
    contactInfo: inst.contactInfo ?? null,
    country: inst.country ?? null,
    currency: inst.currency,
    dateFormat: inst.dateFormat,
    status: inst.status,
    timezone: inst.timezone,
    locale: inst.locale,
    maintenanceMode: inst.maintenanceMode,
    isDemoData: inst.isDemoData,
    branding: {
      displayName: brand?.displayName ?? inst.name,
      tagline: brand?.tagline ?? null,
      logoUrl: brand?.logoUrl ?? null,
      darkLogoUrl: brand?.darkLogoUrl ?? null,
      faviconUrl: brand?.faviconUrl ?? null,
      primaryColor: brand?.primaryColor ?? '#172B4D',
      secondaryColor: brand?.secondaryColor ?? '#315B91',
      accentColor: brand?.accentColor ?? '#2563EB',
      backgroundColor: brand?.backgroundColor ?? '#F7F8FA',
      fontFamily: brand?.fontFamily ?? 'Inter, sans-serif',
      footerText: brand?.footerText ?? null,
      customCss: brand?.customCss ?? null,
      loginTitle: brand?.loginTitle ?? null,
      loginSubtitle: brand?.loginSubtitle ?? null,
      homepageHeadline: brand?.homepageHeadline ?? null,
      homepageSubtitle: brand?.homepageSubtitle ?? null,
    },
  };
}

export async function getInstitutionById(institutionId: string): Promise<ResolvedInstitution | null> {
  await ensureMigrated();
  const cached = cacheGet<ResolvedInstitution>(`inst:${institutionId}`);
  if (cached) return cached;

  const db = getDb();
  const rows = await db
    .select()
    .from(institutions)
    .leftJoin(brandingConfigs, eq(institutions.id, brandingConfigs.institutionId))
    .where(and(eq(institutions.id, institutionId), isNull(institutions.deletedAt)))
    .limit(1);

  const row = rows[0];
  if (!row) return null;
  const mapped = mapInstitutionWithBranding(row.institutions, row.branding_configs);
  cacheSet(`inst:${institutionId}`, mapped, 20_000);
  return mapped;
}

export async function getInstitutionBySlug(slug: string): Promise<ResolvedInstitution | null> {
  await ensureMigrated();
  const db = getDb();
  const rows = await db
    .select()
    .from(institutions)
    .leftJoin(brandingConfigs, eq(institutions.id, brandingConfigs.institutionId))
    .where(and(eq(institutions.slug, slug.toLowerCase()), isNull(institutions.deletedAt)))
    .limit(1);

  const row = rows[0];
  if (!row) return null;
  return mapInstitutionWithBranding(row.institutions, row.branding_configs);
}

export async function getFirstActiveInstitution(): Promise<ResolvedInstitution | null> {
  await ensureMigrated();
  const db = getDb();
  const rows = await db
    .select()
    .from(institutions)
    .leftJoin(brandingConfigs, eq(institutions.id, brandingConfigs.institutionId))
    .where(isNull(institutions.deletedAt))
    .orderBy(asc(institutions.createdAt))
    .limit(1);

  const row = rows[0];
  if (!row) return null;
  return mapInstitutionWithBranding(row.institutions, row.branding_configs);
}

export async function isSystemInitialized(): Promise<boolean> {
  await ensureMigrated();
  const db = getDb();
  const rows = await db.select({ id: institutions.id }).from(institutions).limit(1);
  return rows.length > 0;
}

export async function resolveInstitutionForRequest(
  req?: NextRequest,
  session?: SessionContext | null,
): Promise<ResolvedInstitution | null> {
  await ensureMigrated();
  const db = getDb();

  if (session && session.institutionId && !session.isPlatformUser) {
    return getInstitutionById(session.institutionId);
  }

  const installState = await getPersistedInstallationState();

  const headerTenant = req?.headers.get('x-acedra-institution')?.trim();
  if (headerTenant && installState.deploymentMode === 'multi') {
    const bySlug = await getInstitutionBySlug(headerTenant);
    if (bySlug) return bySlug;
    if (/^[0-9a-f-]{36}$/i.test(headerTenant)) {
      const byId = await getInstitutionById(headerTenant);
      if (byId) return byId;
    }
  }

  const hostHeader = req?.headers.get('x-forwarded-host') ?? req?.headers.get('host');
  if (hostHeader && installState.deploymentMode === 'multi') {
    const hostname = hostHeader.split(':')[0]?.toLowerCase();
    if (hostname && hostname !== 'localhost' && hostname !== '127.0.0.1') {
      const domainMatch = await db
        .select()
        .from(institutions)
        .leftJoin(brandingConfigs, eq(institutions.id, brandingConfigs.institutionId))
        .where(and(eq(institutions.customDomain, hostname), isNull(institutions.deletedAt)))
        .limit(1);
      if (domainMatch[0]) {
        return mapInstitutionWithBranding(domainMatch[0].institutions, domainMatch[0].branding_configs);
      }

      const sub = hostname.split('.')[0];
      if (sub) {
        const bySub = await getInstitutionBySlug(sub);
        if (bySub) return bySub;
      }
    }
  }

  const slugParam = req?.nextUrl.searchParams.get('institution')?.trim();
  if (slugParam && installState.deploymentMode === 'multi') {
    const bySlug = await getInstitutionBySlug(slugParam);
    if (bySlug) return bySlug;
  }

  if (installState.deploymentMode === 'single') {
    if (installState.primaryInstitutionId) {
      const primary = await getInstitutionById(installState.primaryInstitutionId);
      if (primary) return primary;
    }
    return getFirstActiveInstitution();
  }

  return session?.institutionId ? getInstitutionById(session.institutionId) : getFirstActiveInstitution();
}
