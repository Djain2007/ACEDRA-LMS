import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { asc, eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import {
  academicCalendarEvents,
  academicTerms,
  academicYears,
  classGroups,
  cohorts,
  programs,
} from '@/server/db/schema';
import { requirePermission, resolveTargetInstitutionId } from '@/server/auth/rbac';
import { requireModuleEnabled } from '@/server/modules/registry';

export async function GET(req: NextRequest) {
  const auth = await requirePermission(req, 'academic.view');
  if (!auth.ok) return auth.response;

  const target = resolveTargetInstitutionId(auth.session);
  if (!target.ok) return target.response;

  const modBlocked = await requireModuleEnabled(target.institutionId, 'academic_years');
  if (modBlocked) return modBlocked;

  const db = getDb();
  const [years, terms, progs, cohList, groups, events] = await Promise.all([
    db.select().from(academicYears).where(eq(academicYears.institutionId, target.institutionId)).orderBy(asc(academicYears.startDate)),
    db.select().from(academicTerms).where(eq(academicTerms.institutionId, target.institutionId)).orderBy(asc(academicTerms.startDate)),
    db.select().from(programs).where(eq(programs.institutionId, target.institutionId)),
    db.select().from(cohorts).where(eq(cohorts.institutionId, target.institutionId)),
    db.select().from(classGroups).where(eq(classGroups.institutionId, target.institutionId)),
    db.select().from(academicCalendarEvents).where(eq(academicCalendarEvents.institutionId, target.institutionId)).orderBy(asc(academicCalendarEvents.startsAt)),
  ]);

  return NextResponse.json({
    years,
    terms,
    programs: progs,
    cohorts: cohList,
    classGroups: groups,
    calendarEvents: events,
  });
}

const createAcademicSchema = z.discriminatedUnion('entity', [
  z.object({
    entity: z.literal('year'),
    name: z.string().min(2).max(100),
    code: z.string().min(2).max(30),
    startDate: z.string(),
    endDate: z.string(),
    isCurrent: z.boolean().default(false),
  }),
  z.object({
    entity: z.literal('term'),
    academicYearId: z.string().uuid(),
    termType: z.enum(['semester', 'term', 'quarter', 'intake', 'batch']).default('term'),
    name: z.string().min(2).max(100),
    code: z.string().min(2).max(30),
    startDate: z.string(),
    endDate: z.string(),
    isCurrent: z.boolean().default(false),
  }),
  z.object({
    entity: z.literal('program'),
    orgUnitId: z.string().uuid().nullable().optional(),
    code: z.string().min(2).max(30),
    name: z.string().min(2).max(120),
    durationLabel: z.string().max(60).optional(),
  }),
  z.object({
    entity: z.literal('cohort'),
    programId: z.string().uuid().nullable().optional(),
    termId: z.string().uuid().nullable().optional(),
    code: z.string().min(2).max(30),
    name: z.string().min(2).max(120),
  }),
  z.object({
    entity: z.literal('class_group'),
    cohortId: z.string().uuid().nullable().optional(),
    name: z.string().min(2).max(120),
  }),
  z.object({
    entity: z.literal('calendar_event'),
    termId: z.string().uuid().nullable().optional(),
    title: z.string().min(2).max(160),
    description: z.string().max(1000).optional(),
    eventType: z.enum(['academic', 'holiday', 'exam', 'deadline']).default('academic'),
    startsAt: z.string(),
    endsAt: z.string().nullable().optional(),
  }),
]);

export async function POST(req: NextRequest) {
  const auth = await requirePermission(req, 'academic.manage');
  if (!auth.ok) return auth.response;

  const target = resolveTargetInstitutionId(auth.session);
  if (!target.ok) return target.response;

  const modBlocked = await requireModuleEnabled(target.institutionId, 'academic_years');
  if (modBlocked) return modBlocked;

  const body = await req.json().catch(() => null);
  const parsed = createAcademicSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid academic entity payload', details: parsed.error.flatten() }, { status: 400 });
  }

  const db = getDb();
  const d = parsed.data;

  if (d.entity === 'year') {
    const [row] = await db
      .insert(academicYears)
      .values({
        institutionId: target.institutionId,
        name: d.name.trim(),
        code: d.code.trim().toUpperCase(),
        startDate: new Date(d.startDate),
        endDate: new Date(d.endDate),
        isCurrent: d.isCurrent,
      })
      .returning();
    return NextResponse.json({ item: row }, { status: 201 });
  }

  if (d.entity === 'term') {
    const [row] = await db
      .insert(academicTerms)
      .values({
        institutionId: target.institutionId,
        academicYearId: d.academicYearId,
        termType: d.termType,
        name: d.name.trim(),
        code: d.code.trim().toUpperCase(),
        startDate: new Date(d.startDate),
        endDate: new Date(d.endDate),
        isCurrent: d.isCurrent,
      })
      .returning();
    return NextResponse.json({ item: row }, { status: 201 });
  }

  if (d.entity === 'program') {
    const [row] = await db
      .insert(programs)
      .values({
        institutionId: target.institutionId,
        orgUnitId: d.orgUnitId ?? null,
        code: d.code.trim().toUpperCase(),
        name: d.name.trim(),
        durationLabel: d.durationLabel ?? null,
      })
      .returning();
    return NextResponse.json({ item: row }, { status: 201 });
  }

  if (d.entity === 'cohort') {
    const [row] = await db
      .insert(cohorts)
      .values({
        institutionId: target.institutionId,
        programId: d.programId ?? null,
        termId: d.termId ?? null,
        code: d.code.trim().toUpperCase(),
        name: d.name.trim(),
      })
      .returning();
    return NextResponse.json({ item: row }, { status: 201 });
  }

  if (d.entity === 'class_group') {
    const [row] = await db
      .insert(classGroups)
      .values({
        institutionId: target.institutionId,
        cohortId: d.cohortId ?? null,
        name: d.name.trim(),
      })
      .returning();
    return NextResponse.json({ item: row }, { status: 201 });
  }

  const [row] = await db
    .insert(academicCalendarEvents)
    .values({
      institutionId: target.institutionId,
      termId: d.termId ?? null,
      title: d.title.trim(),
      description: d.description ?? null,
      eventType: d.eventType,
      startsAt: new Date(d.startsAt),
      endsAt: d.endsAt ? new Date(d.endsAt) : null,
    })
    .returning();
  return NextResponse.json({ item: row }, { status: 201 });
}
