import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { and, eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { courseSections } from '@/server/db/schema';
import { requireAuth } from '@/server/auth/rbac';
import { canManageCourse } from '@/server/courses/access';

const createSectionSchema = z.object({
  title: z.string().min(1).max(160),
  description: z.string().max(1000).optional(),
  isPublished: z.boolean().default(false),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ courseId: string }> },
) {
  const { courseId } = await context.params;
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;

  const check = await canManageCourse(auth.session, courseId);
  if (!check.allowed || !check.course) {
    return NextResponse.json({ error: 'Not authorized to edit this course' }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const parsed = createSectionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid section payload' }, { status: 400 });
  }

  const db = getDb();
  const existing = await db.select({ id: courseSections.id }).from(courseSections).where(eq(courseSections.courseId, courseId));

  const [created] = await db
    .insert(courseSections)
    .values({
      institutionId: check.course.institutionId,
      courseId,
      title: parsed.data.title.trim(),
      description: parsed.data.description?.trim() ?? null,
      sortOrder: existing.length + 1,
      isPublished: parsed.data.isPublished,
    })
    .returning();

  return NextResponse.json({ section: created }, { status: 201 });
}

const reorderSectionsSchema = z.object({
  orderedIds: z.array(z.string().uuid()),
});

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ courseId: string }> },
) {
  const { courseId } = await context.params;
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;

  const check = await canManageCourse(auth.session, courseId);
  if (!check.allowed) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const body = await req.json().catch(() => null);
  const parsed = reorderSectionsSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: 'Invalid reorder payload' }, { status: 400 });

  const db = getDb();
  for (let i = 0; i < parsed.data.orderedIds.length; i++) {
    await db
      .update(courseSections)
      .set({ sortOrder: i + 1, updatedAt: new Date() })
      .where(and(eq(courseSections.id, parsed.data.orderedIds[i]!), eq(courseSections.courseId, courseId)));
  }
  return NextResponse.json({ ok: true });
}

const patchSectionSchema = z.object({
  sectionId: z.string().uuid(),
  title: z.string().min(1).max(160).optional(),
  isPublished: z.boolean().optional(),
  completionRule: z.enum(['all_required', 'any_one', 'manual']).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ courseId: string }> },
) {
  const { courseId } = await context.params;
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;

  const check = await canManageCourse(auth.session, courseId);
  if (!check.allowed) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const body = await req.json().catch(() => null);
  const parsed = patchSectionSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: 'Invalid section update' }, { status: 400 });

  const db = getDb();
  await db
    .update(courseSections)
    .set({
      ...(parsed.data.title ? { title: parsed.data.title.trim() } : {}),
      ...(parsed.data.isPublished !== undefined ? { isPublished: parsed.data.isPublished } : {}),
      ...(parsed.data.completionRule ? { completionRule: parsed.data.completionRule } : {}),
      updatedAt: new Date(),
    })
    .where(and(eq(courseSections.id, parsed.data.sectionId), eq(courseSections.courseId, courseId)));

  return NextResponse.json({ ok: true });
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ courseId: string }> },
) {
  const { courseId } = await context.params;
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;

  const check = await canManageCourse(auth.session, courseId);
  if (!check.allowed) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const sectionId = req.nextUrl.searchParams.get('sectionId');
  if (!sectionId) return NextResponse.json({ error: 'sectionId required' }, { status: 400 });

  const db = getDb();
  await db.delete(courseSections).where(and(eq(courseSections.id, sectionId), eq(courseSections.courseId, courseId)));
  return NextResponse.json({ ok: true });
}
