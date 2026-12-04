import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { and, desc, eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { announcements, courses, users } from '@/server/db/schema';
import { requireAuth, requirePermission, resolveTargetInstitutionId } from '@/server/auth/rbac';
import { requireModuleEnabled } from '@/server/modules/registry';

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;

  const target = resolveTargetInstitutionId(auth.session);
  if (!target.ok) return target.response;

  const modBlocked = await requireModuleEnabled(target.institutionId, 'announcements');
  if (modBlocked) return modBlocked;

  const db = getDb();
  const rows = await db
    .select({
      announcement: announcements,
      authorName: users.displayName,
      courseTitle: courses.title,
    })
    .from(announcements)
    .innerJoin(users, eq(announcements.authorId, users.id))
    .leftJoin(courses, eq(announcements.courseId, courses.id))
    .where(eq(announcements.institutionId, target.institutionId))
    .orderBy(desc(announcements.publishedAt))
    .limit(30);

  return NextResponse.json({
    announcements: rows.map((r) => ({
      ...r.announcement,
      authorName: r.authorName,
      courseTitle: r.courseTitle,
    })),
  });
}

const createAnnSchema = z.object({
  courseId: z.string().uuid().nullable().optional(),
  title: z.string().min(2).max(160),
  body: z.string().min(2).max(10000),
});

export async function POST(req: NextRequest) {
  const auth = await requirePermission(req, 'announcements.manage');
  if (!auth.ok) return auth.response;

  const target = resolveTargetInstitutionId(auth.session);
  if (!target.ok) return target.response;

  const modBlocked = await requireModuleEnabled(target.institutionId, 'announcements');
  if (modBlocked) return modBlocked;

  const body = await req.json().catch(() => null);
  const parsed = createAnnSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: 'Invalid announcement payload' }, { status: 400 });

  const db = getDb();
  if (parsed.data.courseId) {
    const [course] = await db
      .select({ id: courses.id })
      .from(courses)
      .where(and(eq(courses.id, parsed.data.courseId), eq(courses.institutionId, target.institutionId)))
      .limit(1);
    if (!course) return NextResponse.json({ error: 'Course not found in this institution' }, { status: 404 });
  }

  const [created] = await db
    .insert(announcements)
    .values({
      institutionId: target.institutionId,
      courseId: parsed.data.courseId ?? null,
      title: parsed.data.title.trim(),
      body: parsed.data.body.trim(),
      authorId: auth.session.userId,
    })
    .returning();

  return NextResponse.json({ announcement: created }, { status: 201 });
}
