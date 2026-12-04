import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { and, eq } from 'drizzle-orm';
import nodemailer from 'nodemailer';
import { getDb } from '@/server/db';
import { ensureMigrated } from '@/server/db/migrate';
import { ensureGlobalCatalogs, seedInstitutionDefaults } from '@/server/db/bootstrap';
import {
  brandingConfigs,
  emailConfigs,
  installationConfig,
  institutions,
  orgLevelDefinitions,
  roleAssignments,
  roles,
  userProfiles,
  users,
} from '@/server/db/schema';
import { hashPassword, validatePasswordStrength } from '@/server/auth/password';
import { encryptSecret } from '@/server/auth/crypto';
import {
  buildSessionCookieOptions,
  createSession,
  getClientIp,
  verifyCsrf,
} from '@/server/auth/session';
import {
  getAcedraMode,
  getPersistedInstallationState,
  invalidateInstallationCache,
  invalidateInstitutionCache,
  isSystemInitialized,
} from '@/server/auth/tenancy';
import { invalidateRbacCache } from '@/server/auth/rbac';
import {
  MODULE_CATALOG,
  MODULE_PRESETS,
  provisionInstitutionModules,
  validateModuleSelection,
} from '@/server/modules/registry';
import { cacheClearAll } from '@/server/cache';
import { recordAuditLog } from '@/server/audit/logger';
import { isValidHexColor } from '@/lib/color';
import { validateSafeExternalUrl } from '@/server/security/sanitize';

const testSmtpSchema = z.object({
  action: z.literal('test_smtp'),
  host: z.string().trim().min(1).max(200),
  port: z.coerce.number().int().min(1).max(65535).default(587),
  securityMode: z.enum(['starttls', 'tls', 'none']).default('starttls'),
  authMethod: z.enum(['login', 'plain', 'cram-md5', 'none']).default('login'),
  username: z.string().max(200).optional(),
  password: z.string().max(500).optional(),
});

const setupSchema = z.object({
  deploymentMode: z.enum(['single', 'multi']).optional(),
  institutionName: z.string().trim().min(2).max(120),
  shortName: z.string().trim().max(40).optional(),
  legalName: z.string().trim().max(160).optional(),
  institutionSlug: z
    .string()
    .trim()
    .min(2)
    .max(60)
    .regex(/^[a-z0-9-]+$/, 'Slug must be lowercase alphanumeric with hyphens'),
  institutionType: z.string().trim().min(2).max(40).default('organization'),
  country: z.string().trim().max(80).optional(),
  timezone: z.string().trim().min(1).max(60).default('UTC'),
  locale: z.string().trim().min(2).max(20).default('en-US'),
  currency: z.string().trim().min(3).max(10).default('USD'),
  dateFormat: z.string().trim().min(3).max(30).default('MMM d, yyyy'),
  websiteUrl: z.string().trim().max(240).optional(),
  officialEmail: z.string().trim().email().optional().or(z.literal('')),
  contactInfo: z.string().trim().max(400).optional(),
  adminDisplayName: z.string().trim().min(2).max(100),
  adminEmail: z.string().trim().email(),
  adminPassword: z.string().min(8).max(128),
  hierarchyPreset: z.enum(['university', 'corporate', 'coaching', 'minimal']).default('minimal'),
  selectedModules: z.array(z.string()).optional(),
  branding: z
    .object({
      primaryColor: z.string().refine(isValidHexColor, 'Invalid primary hex color').optional(),
      secondaryColor: z.string().refine(isValidHexColor, 'Invalid secondary hex color').optional(),
      accentColor: z.string().refine(isValidHexColor, 'Invalid accent hex color').optional(),
      backgroundColor: z.string().refine(isValidHexColor, 'Invalid background hex color').optional(),
      fontFamily: z.string().max(120).optional(),
      logoUrl: z.string().max(500).optional(),
      darkLogoUrl: z.string().max(500).optional(),
      faviconUrl: z.string().max(500).optional(),
      loginTitle: z.string().max(160).optional(),
      loginSubtitle: z.string().max(300).optional(),
      homepageHeadline: z.string().max(200).optional(),
      homepageSubtitle: z.string().max(400).optional(),
    })
    .optional(),
  smtp: z
    .object({
      enabled: z.boolean().default(false),
      host: z.string().max(200).optional(),
      port: z.coerce.number().int().min(1).max(65535).default(587),
      securityMode: z.enum(['starttls', 'tls', 'none']).default('starttls'),
      authMethod: z.enum(['login', 'plain', 'cram-md5', 'none']).default('login'),
      username: z.string().max(200).optional(),
      password: z.string().max(500).optional(),
      senderEmail: z.string().max(200).optional(),
      senderName: z.string().max(120).optional(),
      replyToEmail: z.string().max(200).optional(),
    })
    .optional(),
  installationChoice: z.literal('clean').default('clean'),
});

const HIERARCHY_PRESETS: Record<
  string,
  Array<{ key: string; singularLabel: string; pluralLabel: string; depthOrder: number; canHoldCourses: boolean }>
> = {
  university: [
    { key: 'campus', singularLabel: 'Campus', pluralLabel: 'Campuses', depthOrder: 1, canHoldCourses: false },
    { key: 'faculty', singularLabel: 'Faculty', pluralLabel: 'Faculties', depthOrder: 2, canHoldCourses: false },
    { key: 'department', singularLabel: 'Department', pluralLabel: 'Departments', depthOrder: 3, canHoldCourses: true },
  ],
  corporate: [
    { key: 'division', singularLabel: 'Division', pluralLabel: 'Divisions', depthOrder: 1, canHoldCourses: false },
    { key: 'department', singularLabel: 'Department', pluralLabel: 'Departments', depthOrder: 2, canHoldCourses: true },
  ],
  coaching: [
    { key: 'center', singularLabel: 'Center', pluralLabel: 'Centers', depthOrder: 1, canHoldCourses: false },
    { key: 'subject_area', singularLabel: 'Subject Area', pluralLabel: 'Subject Areas', depthOrder: 2, canHoldCourses: true },
  ],
  minimal: [{ key: 'unit', singularLabel: 'Unit', pluralLabel: 'Units', depthOrder: 1, canHoldCourses: true }],
};

function validateSmtpHostForSetup(host: string): { valid: boolean; reason?: string } {
  const trimmed = host.trim();
  if (/^(169\.254\.|metadata\.google\.internal|100\.100\.100\.200)/i.test(trimmed)) {
    return { valid: false, reason: 'Metadata endpoints are disallowed for SMTP connections.' };
  }
  if (process.env.NODE_ENV === 'production' && process.env.ACEDRA_ALLOW_PRIVATE_SMTP !== 'true') {
    const urlCheck = validateSafeExternalUrl(`smtp://${trimmed}`.replace('smtp://', 'https://'));
    if (!urlCheck.valid) {
      return {
        valid: false,
        reason: `${urlCheck.reason ?? 'Private SMTP host blocked'} (set ACEDRA_ALLOW_PRIVATE_SMTP=true for internal relays).`,
      };
    }
  }
  return { valid: true };
}

export async function GET() {
  const state = await getPersistedInstallationState();
  return NextResponse.json({
    initialized: state.initialized,
    mode: state.deploymentMode,
    isDemoSeeded: state.isDemoSeeded,
    moduleCatalog: MODULE_CATALOG,
    modulePresets: MODULE_PRESETS,
  });
}

export async function POST(req: NextRequest) {
  if (!verifyCsrf(req)) {
    return NextResponse.json({ error: 'Invalid origin' }, { status: 403 });
  }

  await ensureMigrated();
  if (await isSystemInitialized()) {
    return NextResponse.json(
      { error: 'Installation is already initialized. Sign in as an administrator.' },
      { status: 409 },
    );
  }

  const body = await req.json().catch(() => null);

  if (body && typeof body === 'object' && body.action === 'test_smtp') {
    const parsedTest = testSmtpSchema.safeParse(body);
    if (!parsedTest.success) {
      return NextResponse.json({ error: 'Invalid SMTP parameters', details: parsedTest.error.flatten() }, { status: 400 });
    }
    const cfg = parsedTest.data;
    const hostCheck = validateSmtpHostForSetup(cfg.host);
    if (!hostCheck.valid) {
      return NextResponse.json({ verified: false, error: hostCheck.reason }, { status: 400 });
    }
    try {
      const transport = nodemailer.createTransport({
        host: cfg.host,
        port: cfg.port,
        secure: cfg.securityMode === 'tls',
        requireTLS: cfg.securityMode === 'starttls',
        connectionTimeout: 8000,
        greetingTimeout: 8000,
        auth:
          cfg.authMethod !== 'none' && cfg.username
            ? {
                user: cfg.username,
                pass: cfg.password ?? '',
              }
            : undefined,
      });
      await transport.verify();
      return NextResponse.json({ verified: true, message: `Connected to ${cfg.host}:${cfg.port}` });
    } catch (err) {
      return NextResponse.json(
        {
          verified: false,
          error: err instanceof Error ? err.message : 'SMTP verification failed',
        },
        { status: 400 },
      );
    }
  }

  const parsed = setupSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Validation failed', details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const data = parsed.data;
  const pwCheck = validatePasswordStrength(data.adminPassword);
  if (!pwCheck.valid) {
    return NextResponse.json(
      { error: `Password does not meet security policy: ${pwCheck.errors.join(' ')}`, errors: pwCheck.errors },
      { status: 400 },
    );
  }

  if (data.websiteUrl) {
    const check = validateSafeExternalUrl(data.websiteUrl);
    if (!check.valid) {
      return NextResponse.json({ error: `Invalid website URL: ${check.reason}` }, { status: 400 });
    }
  }

  for (const [label, urlVal] of [
    ['logoUrl', data.branding?.logoUrl],
    ['darkLogoUrl', data.branding?.darkLogoUrl],
    ['faviconUrl', data.branding?.faviconUrl],
  ] as const) {
    if (urlVal) {
      const check = validateSafeExternalUrl(urlVal, { allowRelative: true });
      if (!check.valid) {
        return NextResponse.json({ error: `Invalid ${label}: ${check.reason}` }, { status: 400 });
      }
    }
  }

  if (data.smtp?.enabled && data.smtp.host) {
    const hostCheck = validateSmtpHostForSetup(data.smtp.host);
    if (!hostCheck.valid) {
      return NextResponse.json({ error: hostCheck.reason }, { status: 400 });
    }
  }

  const requestedModules = data.selectedModules ?? MODULE_PRESETS.full.keys;
  const modValidation = validateModuleSelection(requestedModules);
  if (!modValidation.valid) {
    return NextResponse.json(
      { error: modValidation.errors.join(' '), errors: modValidation.errors },
      { status: 400 },
    );
  }

  const deploymentMode = data.deploymentMode ?? getAcedraMode();
  const db = getDb();
  await ensureGlobalCatalogs(db);

  // Guard against concurrent setup initialization races
  if (await isSystemInitialized()) {
    return NextResponse.json(
      { error: 'Installation is already initialized. Sign in as an administrator.' },
      { status: 409 },
    );
  }

  let inst: typeof institutions.$inferSelect;
  try {
    const inserted = await db
      .insert(institutions)
      .values({
        name: data.institutionName,
        shortName: data.shortName || null,
        legalName: data.legalName || null,
        slug: data.institutionSlug.toLowerCase(),
        institutionType: data.institutionType,
        country: data.country || null,
        timezone: data.timezone,
        locale: data.locale,
        currency: data.currency,
        dateFormat: data.dateFormat,
        websiteUrl: data.websiteUrl || null,
        officialEmail: data.officialEmail || null,
        contactInfo: data.contactInfo || null,
        isDemoData: false,
        demoSeedTag: null,
      })
      .returning();
    inst = inserted[0]!;
  } catch {
    if (await isSystemInitialized()) {
      return NextResponse.json(
        { error: 'Installation is already initialized. Sign in as an administrator.' },
        { status: 409 },
      );
    }
    throw new Error('Failed to create initial organization record.');
  }

  const roleMap = await seedInstitutionDefaults(db, inst.id, inst.name);
  await provisionInstitutionModules(inst.id, modValidation.normalized);

  const b = data.branding ?? {};
  await db
    .update(brandingConfigs)
    .set({
      primaryColor: b.primaryColor ? b.primaryColor.toUpperCase() : '#172B4D',
      secondaryColor: b.secondaryColor ? b.secondaryColor.toUpperCase() : '#315B91',
      accentColor: b.accentColor ? b.accentColor.toUpperCase() : '#2563EB',
      backgroundColor: b.backgroundColor ? b.backgroundColor.toUpperCase() : '#F7F8FA',
      fontFamily: b.fontFamily || 'Inter, sans-serif',
      logoUrl: b.logoUrl?.trim() || null,
      darkLogoUrl: b.darkLogoUrl?.trim() || null,
      faviconUrl: b.faviconUrl?.trim() || null,
      loginTitle: b.loginTitle?.trim() || `Sign in to ${inst.name}`,
      loginSubtitle: b.loginSubtitle?.trim() || 'Sign in to access your courses and learning workspace.',
      homepageHeadline: b.homepageHeadline?.trim() || `${inst.name} Learning Portal`,
      homepageSubtitle: b.homepageSubtitle?.trim() || 'Learning infrastructure, built for everyone.',
      updatedAt: new Date(),
    })
    .where(eq(brandingConfigs.institutionId, inst.id));

  if (data.smtp?.enabled && data.smtp.host) {
    await db
      .insert(emailConfigs)
      .values({
        institutionId: inst.id,
        providerType: 'smtp',
        host: data.smtp.host.trim(),
        port: data.smtp.port,
        authMethod: data.smtp.authMethod,
        username: data.smtp.username?.trim() || null,
        passwordEncrypted: data.smtp.password ? encryptSecret(data.smtp.password) : null,
        securityMode: data.smtp.securityMode,
        senderEmail: data.smtp.senderEmail?.trim() || data.officialEmail || data.adminEmail.toLowerCase(),
        senderName: data.smtp.senderName?.trim() || inst.name,
        replyToEmail: data.smtp.replyToEmail?.trim() || null,
        defaultLanguage: data.locale.slice(0, 2) || 'en',
        enabled: true,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: emailConfigs.institutionId,
        set: {
          providerType: 'smtp',
          host: data.smtp.host.trim(),
          port: data.smtp.port,
          authMethod: data.smtp.authMethod,
          username: data.smtp.username?.trim() || null,
          passwordEncrypted: data.smtp.password ? encryptSecret(data.smtp.password) : null,
          securityMode: data.smtp.securityMode,
          senderEmail: data.smtp.senderEmail?.trim() || data.officialEmail || data.adminEmail.toLowerCase(),
          senderName: data.smtp.senderName?.trim() || inst.name,
          replyToEmail: data.smtp.replyToEmail?.trim() || null,
          enabled: true,
          updatedAt: new Date(),
        },
      });
  }

  const preset = HIERARCHY_PRESETS[data.hierarchyPreset] ?? HIERARCHY_PRESETS.minimal!;
  for (const lvl of preset) {
    await db.insert(orgLevelDefinitions).values({
      institutionId: inst.id,
      ...lvl,
    });
  }

  const ownerHash = await hashPassword(data.adminPassword);
  const [ownerUser] = await db
    .insert(users)
    .values({
      institutionId: inst.id,
      email: data.adminEmail.toLowerCase(),
      passwordHash: ownerHash,
      displayName: data.adminDisplayName,
      emailVerified: true,
      isPlatformUser: deploymentMode === 'multi',
    })
    .returning();

  await db.insert(userProfiles).values({
    userId: ownerUser!.id,
    institutionId: inst.id,
    title: 'Organization Administrator',
  });

  const ownerRoleId = roleMap.get('institution_owner');
  if (ownerRoleId) {
    await db.insert(roleAssignments).values({
      userId: ownerUser!.id,
      roleId: ownerRoleId,
      institutionId: inst.id,
      scopeType: 'institution',
      scopeId: inst.id,
      assignedBy: ownerUser!.id,
    });
  }

  if (deploymentMode === 'multi') {
    const [platformRole] = await db
      .select({ id: roles.id })
      .from(roles)
      .where(and(eq(roles.key, 'platform_super_admin'), eq(roles.tier, 'platform')))
      .limit(1);
    if (platformRole) {
      await db.insert(roleAssignments).values({
        userId: ownerUser!.id,
        roleId: platformRole.id,
        institutionId: null,
        scopeType: 'platform',
        scopeId: 'global',
        assignedBy: ownerUser!.id,
      });
    }
  }

  await db
    .insert(installationConfig)
    .values({
      id: 'singleton',
      deploymentMode,
      initializedAt: new Date(),
      primaryInstitutionId: inst.id,
      isDemoSeeded: false,
      demoSeedTag: null,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: installationConfig.id,
      set: {
        deploymentMode,
        initializedAt: new Date(),
        primaryInstitutionId: inst.id,
        isDemoSeeded: false,
        demoSeedTag: null,
        updatedAt: new Date(),
      },
    });

  invalidateInstallationCache();
  invalidateInstitutionCache();
  invalidateRbacCache();
  cacheClearAll();

  await recordAuditLog({
    institutionId: inst.id,
    actorUserId: ownerUser!.id,
    action: 'installation.initialized',
    targetType: 'institution',
    targetId: inst.id,
    ipAddress: getClientIp(req),
    metadata: {
      slug: inst.slug,
      deploymentMode,
      preset: data.hierarchyPreset,
      moduleCount: modValidation.normalized.length,
    },
  });

  const session = await createSession({
    userId: ownerUser!.id,
    institutionId: inst.id,
    userAgent: req.headers.get('user-agent'),
    ipAddress: getClientIp(req),
  });

  const response = NextResponse.json(
    {
      institution: {
        id: inst.id,
        name: inst.name,
        slug: inst.slug,
        deploymentMode,
      },
      user: {
        id: ownerUser!.id,
        email: ownerUser!.email,
        displayName: ownerUser!.displayName,
      },
      enabledModulesCount: modValidation.normalized.length,
    },
    { status: 201 },
  );
  const cookieOpts = buildSessionCookieOptions(session.expiresAt);
  response.cookies.set(cookieOpts.name, session.token, cookieOpts);
  return response;
}
