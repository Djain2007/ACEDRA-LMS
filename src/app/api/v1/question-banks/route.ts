import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { and, eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { courses, questionBanks, questions } from '@/server/db/schema';
import { requirePermission, resolveTargetInstitutionId } from '@/server/auth/rbac';
import { requireModuleEnabled } from '@/server/modules/registry';

const QUESTION_TYPES = [
  'mcq',
  'multi_select',
  'true_false',
  'short_answer',
  'long_answer',
  'fill_blank',
  'matching',
  'ordering',
  'numerical',
  'essay',
  'file_response',
] as const;

export async function GET(req: NextRequest) {
  const auth = await requirePermission(req, 'question_banks.manage');
  if (!auth.ok) return auth.response;

  const target = resolveTargetInstitutionId(auth.session);
  if (!target.ok) return target.response;

  const modBlocked = await requireModuleEnabled(target.institutionId, 'question_banks');
  if (modBlocked) return modBlocked;

  const db = getDb();
  const [banks, items] = await Promise.all([
    db.select().from(questionBanks).where(eq(questionBanks.institutionId, target.institutionId)),
    db.select().from(questions).where(eq(questions.institutionId, target.institutionId)),
  ]);

  return NextResponse.json({
    banks: banks.map((b) => ({
      ...b,
      questions: items.filter((q) => q.bankId === b.id),
    })),
    questions: items,
  });
}

const createBankOrQuestionSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('bank'),
    title: z.string().min(2).max(160),
    description: z.string().max(500).optional(),
    courseId: z.string().uuid().nullable().optional(),
  }),
  z.object({
    kind: z.literal('question'),
    bankId: z.string().uuid(),
    questionType: z.enum(QUESTION_TYPES),
    prompt: z.string().min(2).max(5000),
    marks: z.number().positive().default(1),
    negativeMarks: z.number().min(0).default(0),
    explanation: z.string().max(2000).optional(),
    configJson: z.record(z.unknown()).default({}),
  }),
]);

export async function POST(req: NextRequest) {
  const auth = await requirePermission(req, 'question_banks.manage');
  if (!auth.ok) return auth.response;

  const target = resolveTargetInstitutionId(auth.session);
  if (!target.ok) return target.response;

  const modBlocked = await requireModuleEnabled(target.institutionId, 'question_banks');
  if (modBlocked) return modBlocked;

  const body = await req.json().catch(() => null);
  const parsed = createBankOrQuestionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid question bank payload', details: parsed.error.flatten() }, { status: 400 });
  }

  const db = getDb();
  if (parsed.data.kind === 'bank') {
    if (parsed.data.courseId) {
      const [course] = await db
        .select({ id: courses.id })
        .from(courses)
        .where(and(eq(courses.id, parsed.data.courseId), eq(courses.institutionId, target.institutionId)))
        .limit(1);
      if (!course) {
        return NextResponse.json({ error: 'Course not found in this institution' }, { status: 404 });
      }
    }
    const [bank] = await db
      .insert(questionBanks)
      .values({
        institutionId: target.institutionId,
        courseId: parsed.data.courseId ?? null,
        title: parsed.data.title.trim(),
        description: parsed.data.description?.trim() ?? null,
        createdBy: auth.session.userId,
      })
      .returning();
    return NextResponse.json({ bank }, { status: 201 });
  }

  const [bank] = await db
    .select({ id: questionBanks.id })
    .from(questionBanks)
    .where(and(eq(questionBanks.id, parsed.data.bankId), eq(questionBanks.institutionId, target.institutionId)))
    .limit(1);
  if (!bank) {
    return NextResponse.json({ error: 'Question bank not found in this institution' }, { status: 404 });
  }

  const [q] = await db
    .insert(questions)
    .values({
      institutionId: target.institutionId,
      bankId: parsed.data.bankId,
      questionType: parsed.data.questionType,
      prompt: parsed.data.prompt.trim(),
      marks: String(parsed.data.marks),
      negativeMarks: String(parsed.data.negativeMarks),
      explanation: parsed.data.explanation ?? null,
      configJson: parsed.data.configJson,
    })
    .returning();

  return NextResponse.json({ question: q }, { status: 201 });
}
