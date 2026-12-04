import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { desc, eq, isNull } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { seedInstitutionDefaults } from '@/server/db/bootstrap';
import {
  institutions,
  orgLevelDefinitions,
  roleAssignments,
  userProfiles,
  users,
} from '@/server/db/schema';
import { requirePermission } from '@/server/auth/rbac';
import { getPersistedInstallationState, invalidateInstallationCache, invalidateInstitutionCache } from '@/server/auth/tenancy';
import { hashPassword } from '@/server/auth/password';
import { recordAuditLog } from '@/server/audit/logger';

export async function GET(req: NextRequest) {
  const auth = await requirePermission(req, 'platform.institutions.manage', { institutionId: null });
  if (!auth.ok) return auth.response;

  const db = getDb();
  const list = await db
    .select()
    .from(institutions)
    .where(isNull(institutions.deletedAt))
    .orderBy(desc(institutions.createdAt));

  return NextResponse.json({ institutions: list });
}

const createInstSchema = z.object({
  name: z.string().min(2).max(120),
  slug: z.string().min(2).max(60).regex(/^[a-z0-9-]+$/),
  institutionType: z.string().min(2).max(40).default('organization'),
  timezone: z.string().default('UTC'),
  ownerEmail: z.string().email().optional(),
  ownerDisplayName: z.string().min(2).max(100).optional(),
  ownerPassword: z.string().min(8).max(128).optional(),
});

export async function POST(req: NextRequest) {
  const auth = await requirePermission(req, 'platform.institutions.manage', { institutionId: null });
  if (!auth.ok) return auth.response;

  const installState = await getPersistedInstallationState();
  if (installState.deploymentMode !== 'multi') {
    return NextResponse.json(
      { error: 'Single-institution deployment mode permits only one active institution.' },
      { status: 403 },
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = createInstSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid institution payload', details: parsed.error.flatten() }, { status: 400 });
  }

  const db = getDb();
  const existing = await db
    .select({ id: institutions.id })
    .from(institutions)
    .where(eq(institutions.slug, parsed.data.slug.toLowerCase()))
    .limit(1);
  if (existing.length > 0) {
    return NextResponse.json({ error: 'Institution slug already exists' }, { status: 409 });
  }

  const [inst] = await db
    .insert(institutions)
    .values({
      name: parsed.data.name.trim(),
      slug: parsed.data.slug.toLowerCase(),
      institutionType: parsed.data.institutionType,
      timezone: parsed.data.timezone,
    })
    .returning();

  const roleMap = await seedInstitutionDefaults(db, inst!.id, inst!.name);
  await db.insert(orgLevelDefinitions).values({
    institutionId: inst!.id,
    key: 'department',
    singularLabel: 'Department',
    pluralLabel: 'Departments',
    depthOrder: 1,
    canHoldCourses: true,
  });

  if (parsed.data.ownerEmail && parsed.data.ownerPassword) {
    const [owner] = await db
      .insert(users)
      .values({
        institutionId: inst!.id,
        email: parsed.data.ownerEmail.toLowerCase().trim(),
        passwordHash: await hashPassword(parsed.data.ownerPassword),
        displayName: parsed.data.ownerDisplayName?.trim() ?? 'Institution Owner',
        emailVerified: true,
        status: 'active',
      })
      .returning();

    await db.insert(userProfiles).values({ userId: owner!.id, institutionId: inst!.id });
    const ownerRoleId = roleMap.get('institution_owner');
    if (ownerRoleId) {
      await db.insert(roleAssignments).values({
        userId: owner!.id,
        roleId: ownerRoleId,
        institutionId: inst!.id,
        scopeType: 'institution',
        scopeId: inst!.id,
        assignedBy: auth.session.userId,
      });
    }
  }

  invalidateInstallationCache();
  invalidateInstitutionCache(inst!.id);

  await recordAuditLog({
    institutionId: inst!.id,
    actorUserId: auth.session.userId,
    action: 'platform.institution_created',
    targetType: 'institution',
    targetId: inst!.id,
  });

  return NextResponse.json({ institution: inst }, { status: 201 });
}

const patchInstSchema = z.object({
  id: z.string().uuid(),
  status: z.enum(['active', 'suspended', 'archived']).optional(),
  maintenanceMode: z.boolean().optional(),
  customDomain: z.string().max(120).nullable().optional(),
});

export async function PATCH(req: NextRequest) {
  const auth = await requirePermission(req, 'platform.institutions.manage', { institutionId: null });
  if (!auth.ok) return auth.response;

  const body = await req.json().catch(() => null);
  const parsed = patchInstSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid institution update payload' }, { status: 400 });
  }

  const db = getDb();
  await db
    .update(institutions)
    .set({
      ...(parsed.data.status ? { status: parsed.data.status } : {}),
      ...(parsed.data.maintenanceMode !== undefined ? { maintenanceMode: parsed.data.maintenanceMode } : {}),
      ...(parsed.data.customDomain !== undefined ? { customDomain: parsed.data.customDomain } : {}),
      updatedAt: new Date(),
    })
    .where(eq(institutions.id, parsed.data.id));

  invalidateInstallationCache();
  invalidateInstitutionCache(parsed.data.id);

  await recordAuditLog({
    institutionId: parsed.data.id,
    actorUserId: auth.session.userId,
    action: 'platform.institution_updated',
    targetType: 'institution',
    targetId: parsed.data.id,
    metadata: parsed.data,
  });

  return NextResponse.json({ ok: true });
}
