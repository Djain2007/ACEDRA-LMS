import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { asc, eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { customProfileFields } from '@/server/db/schema';
import { requirePermission, resolveTargetInstitutionId } from '@/server/auth/rbac';

export async function GET(req: NextRequest) {
  const auth = await requirePermission(req, 'customization.manage');
  if (!auth.ok) return auth.response;

  const target = resolveTargetInstitutionId(auth.session);
  if (!target.ok) return target.response;

  const db = getDb();
  const fields = await db
    .select()
    .from(customProfileFields)
    .where(eq(customProfileFields.institutionId, target.institutionId))
    .orderBy(asc(customProfileFields.sortOrder));

  return NextResponse.json({ fields });
}

const createFieldSchema = z.object({
  fieldKey: z.string().min(2).max(40).regex(/^[a-z0-9_]+$/),
  label: z.string().min(2).max(80),
  fieldType: z.enum(['text', 'number', 'select', 'date', 'boolean']).default('text'),
  isRequired: z.boolean().default(false),
});

export async function POST(req: NextRequest) {
  const auth = await requirePermission(req, 'customization.manage');
  if (!auth.ok) return auth.response;

  const target = resolveTargetInstitutionId(auth.session);
  if (!target.ok) return target.response;

  const body = await req.json().catch(() => null);
  const parsed = createFieldSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: 'Invalid custom field payload' }, { status: 400 });

  const db = getDb();
  const [created] = await db
    .insert(customProfileFields)
    .values({
      institutionId: target.institutionId,
      fieldKey: parsed.data.fieldKey,
      label: parsed.data.label.trim(),
      fieldType: parsed.data.fieldType,
      isRequired: parsed.data.isRequired,
    })
    .returning();

  return NextResponse.json({ field: created }, { status: 201 });
}
