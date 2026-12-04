import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { gradingScales } from '@/server/db/schema';
import { requireAuth, requirePermission, resolveTargetInstitutionId } from '@/server/auth/rbac';

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;

  const target = resolveTargetInstitutionId(auth.session);
  if (!target.ok) return target.response;

  const db = getDb();
  const scales = await db.select().from(gradingScales).where(eq(gradingScales.institutionId, target.institutionId));
  return NextResponse.json({ scales });
}

const createScaleSchema = z.object({
  name: z.string().min(2).max(100),
  scaleType: z.enum(['percentage', 'points', 'letter', 'custom']),
  isDefault: z.boolean().default(false),
  bandsJson: z.array(
    z.object({
      label: z.string().min(1),
      minPercent: z.number(),
      maxPercent: z.number(),
      gpaPoints: z.number().optional(),
    }),
  ),
});

export async function POST(req: NextRequest) {
  const auth = await requirePermission(req, 'grading_scales.manage');
  if (!auth.ok) return auth.response;

  const body = await req.json().catch(() => null);
  const parsed = createScaleSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: 'Invalid grading scale' }, { status: 400 });

  const db = getDb();
  if (parsed.data.isDefault) {
    await db
      .update(gradingScales)
      .set({ isDefault: false })
      .where(eq(gradingScales.institutionId, auth.institutionId!));
  }

  const [created] = await db
    .insert(gradingScales)
    .values({
      institutionId: auth.institutionId!,
      name: parsed.data.name.trim(),
      scaleType: parsed.data.scaleType,
      isDefault: parsed.data.isDefault,
      bandsJson: parsed.data.bandsJson,
    })
    .returning();

  return NextResponse.json({ scale: created }, { status: 201 });
}
