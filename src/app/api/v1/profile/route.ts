import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { and, eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import {
  awardedBadges,
  badges,
  customProfileFields,
  customProfileValues,
  issuedCertificates,
  userProfiles,
  users,
} from '@/server/db/schema';
import { requireAuth } from '@/server/auth/rbac';

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;

  const db = getDb();
  const [userRow, profileRow, certs, earnedBadges, fields, fieldVals] = await Promise.all([
    db
      .select({
        id: users.id,
        email: users.email,
        displayName: users.displayName,
        firstName: users.firstName,
        lastName: users.lastName,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(eq(users.id, auth.session.userId))
      .limit(1),
    db.select().from(userProfiles).where(eq(userProfiles.userId, auth.session.userId)).limit(1),
    db.select().from(issuedCertificates).where(eq(issuedCertificates.userId, auth.session.userId)),
    db
      .select({ awarded: awardedBadges, badge: badges })
      .from(awardedBadges)
      .innerJoin(badges, eq(awardedBadges.badgeId, badges.id))
      .where(eq(awardedBadges.userId, auth.session.userId)),
    auth.session.institutionId
      ? db.select().from(customProfileFields).where(eq(customProfileFields.institutionId, auth.session.institutionId))
      : Promise.resolve([]),
    db.select().from(customProfileValues).where(eq(customProfileValues.userId, auth.session.userId)),
  ]);

  const valMap = new Map(fieldVals.map((v) => [v.fieldId, v.valueText]));

  return NextResponse.json({
    user: userRow[0] ?? null,
    profile: profileRow[0] ?? null,
    certificates: certs,
    badges: earnedBadges.map((b) => ({ ...b.badge, awardedAt: b.awarded.awardedAt })),
    customFields: fields.map((f) => ({
      ...f,
      value: valMap.get(f.id) ?? '',
    })),
  });
}

const updateProfileSchema = z.object({
  displayName: z.string().min(2).max(100).optional(),
  phone: z.string().max(40).nullable().optional(),
  bio: z.string().max(2000).nullable().optional(),
  timezone: z.string().max(60).nullable().optional(),
  customValues: z.record(z.string()).optional(),
});

export async function PATCH(req: NextRequest) {
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;

  const body = await req.json().catch(() => null);
  const parsed = updateProfileSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: 'Invalid profile payload' }, { status: 400 });

  const db = getDb();
  if (parsed.data.displayName) {
    await db
      .update(users)
      .set({ displayName: parsed.data.displayName.trim(), updatedAt: new Date() })
      .where(eq(users.id, auth.session.userId));
  }

  const existing = await db.select().from(userProfiles).where(eq(userProfiles.userId, auth.session.userId)).limit(1);
  if (existing[0]) {
    await db
      .update(userProfiles)
      .set({
        phone: parsed.data.phone !== undefined ? parsed.data.phone : existing[0].phone,
        bio: parsed.data.bio !== undefined ? parsed.data.bio : existing[0].bio,
        timezone: parsed.data.timezone !== undefined ? parsed.data.timezone : existing[0].timezone,
        updatedAt: new Date(),
      })
      .where(eq(userProfiles.userId, auth.session.userId));
  } else {
    await db.insert(userProfiles).values({
      userId: auth.session.userId,
      institutionId: auth.session.institutionId,
      phone: parsed.data.phone ?? null,
      bio: parsed.data.bio ?? null,
      timezone: parsed.data.timezone ?? null,
    });
  }

  if (parsed.data.customValues && auth.session.institutionId) {
    const instFields = await db
      .select({ id: customProfileFields.id })
      .from(customProfileFields)
      .where(eq(customProfileFields.institutionId, auth.session.institutionId));
    const allowedFieldIds = new Set(instFields.map((f) => f.id));

    for (const [fieldId, val] of Object.entries(parsed.data.customValues)) {
      if (!allowedFieldIds.has(fieldId)) continue;
      const ex = await db
        .select({ id: customProfileValues.id })
        .from(customProfileValues)
        .where(and(eq(customProfileValues.userId, auth.session.userId), eq(customProfileValues.fieldId, fieldId)))
        .limit(1);
      if (ex[0]) {
        await db.update(customProfileValues).set({ valueText: val, updatedAt: new Date() }).where(eq(customProfileValues.id, ex[0].id));
      } else {
        await db.insert(customProfileValues).values({ userId: auth.session.userId, fieldId, valueText: val });
      }
    }
  }

  return NextResponse.json({ ok: true });
}
