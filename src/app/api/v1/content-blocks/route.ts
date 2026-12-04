import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { contentBlocks, courseCategories } from '@/server/db/schema';
import { requirePermission, resolveTargetInstitutionId } from '@/server/auth/rbac';

export async function GET(req: NextRequest) {
  const auth = await requirePermission(req, 'courses.view');
  if (!auth.ok) return auth.response;

  const target = resolveTargetInstitutionId(auth.session);
  if (!target.ok) return target.response;

  const db = getDb();
  const [blocks, categories] = await Promise.all([
    db.select().from(contentBlocks).where(eq(contentBlocks.institutionId, target.institutionId)),
    db.select().from(courseCategories).where(eq(courseCategories.institutionId, target.institutionId)),
  ]);

  return NextResponse.json({ blocks, categories });
}

const createBlockSchema = z.object({
  title: z.string().min(1).max(120),
  blockType: z.string().default('rich_text'),
  contentJson: z.record(z.unknown()),
  isSharedInstitution: z.boolean().default(true),
});

export async function POST(req: NextRequest) {
  const auth = await requirePermission(req, 'courses.edit');
  if (!auth.ok) return auth.response;

  const target = resolveTargetInstitutionId(auth.session);
  if (!target.ok) return target.response;

  const body = await req.json().catch(() => null);
  const parsed = createBlockSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: 'Invalid content block payload' }, { status: 400 });

  const db = getDb();
  const [block] = await db
    .insert(contentBlocks)
    .values({
      institutionId: target.institutionId,
      title: parsed.data.title.trim(),
      blockType: parsed.data.blockType,
      contentJson: parsed.data.contentJson,
      isSharedInstitution: parsed.data.isSharedInstitution,
      createdBy: auth.session.userId,
    })
    .returning();

  return NextResponse.json({ block }, { status: 201 });
}
