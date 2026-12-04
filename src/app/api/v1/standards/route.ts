import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { and, asc, eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import {
  courseSections,
  courses,
  lessons,
  questionBanks,
  questions,
  roleAssignments,
  roles,
  users,
} from '@/server/db/schema';
import { requirePermission, resolveTargetInstitutionId } from '@/server/auth/rbac';
import { requireModuleEnabled } from '@/server/modules/registry';
import {
  exportCommonCartridgeManifest,
  exportOneRosterUsersCsv,
  exportQtiXml,
  parseCommonCartridgeXml,
  parseOneRosterUsersCsv,
  parseQtiXml,
} from '@/server/standards';
import { hashPassword } from '@/server/auth/password';
import { generateOpaqueToken } from '@/server/auth/crypto';
import { courses as coursesTable, roles as rolesTable } from '@/server/db/schema';

export async function GET(req: NextRequest) {
  const auth = await requirePermission(req, 'integrations.manage');
  if (!auth.ok) return auth.response;

  const target = resolveTargetInstitutionId(auth.session);
  if (!target.ok) return target.response;

  const format = req.nextUrl.searchParams.get('format');
  const db = getDb();

  if (format === 'oneroster_users') {
    const blocked = await requireModuleEnabled(target.institutionId, 'oneroster');
    if (blocked) return blocked;
    const instUsers = await db
      .select({ id: users.id, email: users.email, displayName: users.displayName, status: users.status })
      .from(users)
      .where(eq(users.institutionId, target.institutionId));
    const assignments = await db
      .select({ userId: roleAssignments.userId, roleKey: roles.key })
      .from(roleAssignments)
      .innerJoin(roles, eq(roleAssignments.roleId, roles.id))
      .where(eq(roleAssignments.institutionId, target.institutionId));
    const roleMap = new Map(assignments.map((a) => [a.userId, a.roleKey]));

    const csv = exportOneRosterUsersCsv(
      instUsers.map((u) => ({ ...u, roleKey: roleMap.get(u.id) ?? 'student' })),
    );
    return new NextResponse(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="oneroster-users.csv"',
      },
    });
  }

  if (format === 'qti_xml') {
    const blocked = await requireModuleEnabled(target.institutionId, 'qti');
    if (blocked) return blocked;
    const bankId = req.nextUrl.searchParams.get('bankId');
    if (!bankId) return NextResponse.json({ error: 'bankId required' }, { status: 400 });

    const [bank] = await db
      .select()
      .from(questionBanks)
      .where(and(eq(questionBanks.id, bankId), eq(questionBanks.institutionId, target.institutionId)))
      .limit(1);
    if (!bank) return NextResponse.json({ error: 'Question bank not found' }, { status: 404 });

    const items = await db.select().from(questions).where(eq(questions.bankId, bank.id));
    const xml = exportQtiXml(bank.title, items);
    return new NextResponse(xml, {
      status: 200,
      headers: {
        'Content-Type': 'application/xml; charset=utf-8',
        'Content-Disposition': `attachment; filename="qti-${bank.id.slice(0, 8)}.xml"`,
      },
    });
  }

  if (format === 'common_cartridge') {
    const blocked = await requireModuleEnabled(target.institutionId, 'common_cartridge');
    if (blocked) return blocked;
    const courseId = req.nextUrl.searchParams.get('courseId');
    if (!courseId) return NextResponse.json({ error: 'courseId required' }, { status: 400 });

    const [course] = await db
      .select()
      .from(courses)
      .where(and(eq(courses.id, courseId), eq(courses.institutionId, target.institutionId)))
      .limit(1);
    if (!course) return NextResponse.json({ error: 'Course not found' }, { status: 404 });

    const [secs, les] = await Promise.all([
      db.select().from(courseSections).where(eq(courseSections.courseId, course.id)).orderBy(asc(courseSections.sortOrder)),
      db.select().from(lessons).where(eq(lessons.courseId, course.id)).orderBy(asc(lessons.sortOrder)),
    ]);

    const xml = exportCommonCartridgeManifest({
      courseId: course.id,
      courseCode: course.code,
      courseTitle: course.title,
      sections: secs.map((s) => ({
        id: s.id,
        title: s.title,
        lessons: les.filter((l) => l.sectionId === s.id).map((l) => ({ id: l.id, title: l.title, lessonType: l.lessonType })),
      })),
    });

    return new NextResponse(xml, {
      status: 200,
      headers: {
        'Content-Type': 'application/xml; charset=utf-8',
        'Content-Disposition': `attachment; filename="imsmanifest-${course.code}.xml"`,
      },
    });
  }

  return NextResponse.json({ error: 'Specify format=oneroster_users | qti_xml | common_cartridge' }, { status: 400 });
}

const importPayloadSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('qti_xml'),
    bankTitle: z.string().min(2).max(120),
    xmlText: z.string().min(20),
  }),
  z.object({
    kind: z.literal('common_cartridge'),
    xmlText: z.string().min(20),
  }),
  z.object({
    kind: z.literal('oneroster_users'),
    csvText: z.string().min(10),
    defaultPassword: z.string().min(8).optional(),
  }),
]);

export async function POST(req: NextRequest) {
  const auth = await requirePermission(req, 'integrations.manage');
  if (!auth.ok) return auth.response;

  const target = resolveTargetInstitutionId(auth.session);
  if (!target.ok) return target.response;

  const body = await req.json().catch(() => null);
  const parsed = importPayloadSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: 'Invalid standards import payload' }, { status: 400 });

  const db = getDb();

  if (parsed.data.kind === 'common_cartridge') {
    const blocked = await requireModuleEnabled(target.institutionId, 'common_cartridge');
    if (blocked) return blocked;

    const cc = parseCommonCartridgeXml(parsed.data.xmlText);
    const [course] = await db
      .insert(coursesTable)
      .values({
        institutionId: target.institutionId,
        code: `${cc.courseCode}-${Date.now().toString(36).slice(-4).toUpperCase()}`,
        title: cc.courseTitle,
        status: 'draft',
        createdBy: auth.session.userId,
      })
      .returning();

    let lessonCount = 0;
    for (let i = 0; i < cc.sections.length; i++) {
      const secDef = cc.sections[i]!;
      const [sec] = await db
        .insert(courseSections)
        .values({
          institutionId: target.institutionId,
          courseId: course!.id,
          title: secDef.title,
          sortOrder: i + 1,
          isPublished: true,
        })
        .returning();
      for (let j = 0; j < secDef.lessons.length; j++) {
        await db.insert(lessons).values({
          institutionId: target.institutionId,
          courseId: course!.id,
          sectionId: sec!.id,
          title: secDef.lessons[j]!.title,
          lessonType: 'rich_text',
          sortOrder: j + 1,
          isPublished: true,
        });
        lessonCount += 1;
      }
    }

    return NextResponse.json({ importedCourse: course, sectionsCount: cc.sections.length, lessonsCount: lessonCount }, { status: 201 });
  }

  if (parsed.data.kind === 'oneroster_users') {
    const blocked = await requireModuleEnabled(target.institutionId, 'oneroster');
    if (blocked) return blocked;

    const parsedUsers = parseOneRosterUsersCsv(parsed.data.csvText);
    if (parsedUsers.length === 0) {
      return NextResponse.json({ error: 'No valid user rows found in OneRoster CSV' }, { status: 400 });
    }

    const instRoles = await db.select().from(rolesTable).where(eq(rolesTable.institutionId, target.institutionId));
    const roleMap = new Map(instRoles.map((r) => [r.key, r.id]));
    const initialPassword = parsed.data.defaultPassword ?? `${generateOpaqueToken(12)}Aa1!`;
    const pwHash = await hashPassword(initialPassword);
    let createdCount = 0;

    for (const u of parsedUsers) {
      const [existing] = await db
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.institutionId, target.institutionId), eq(users.email, u.email)))
        .limit(1);
      if (existing) continue;

      const [createdUser] = await db
        .insert(users)
        .values({
          institutionId: target.institutionId,
          email: u.email,
          displayName: u.displayName,
          passwordHash: pwHash,
          status: u.status,
          emailVerified: true,
        })
        .returning();

      const roleId = roleMap.get(u.roleKey) ?? roleMap.get('student');
      if (roleId && createdUser) {
        await db.insert(roleAssignments).values({
          userId: createdUser.id,
          roleId,
          institutionId: target.institutionId,
          scopeType: 'institution',
          scopeId: target.institutionId,
          assignedBy: auth.session.userId,
        });
      }
      createdCount += 1;
    }

    return NextResponse.json({ importedCount: createdCount, totalParsed: parsedUsers.length }, { status: 201 });
  }

  const modBlocked = await requireModuleEnabled(target.institutionId, 'qti');
  if (modBlocked) return modBlocked;

  const items = parseQtiXml(parsed.data.xmlText);
  if (items.length === 0) {
    return NextResponse.json({ error: 'No <qti-assessment-item> elements found in XML' }, { status: 400 });
  }
  const [bank] = await db
    .insert(questionBanks)
    .values({
      institutionId: target.institutionId,
      title: parsed.data.bankTitle.trim(),
      createdBy: auth.session.userId,
    })
    .returning();

  for (const item of items) {
    await db.insert(questions).values({
      institutionId: target.institutionId,
      bankId: bank!.id,
      questionType: item.questionType,
      prompt: item.prompt,
      marks: String(item.marks),
      configJson: item.options.length > 0 ? { options: item.options, correctIndex: item.correctIndex } : {},
    });
  }

  return NextResponse.json({ bankId: bank!.id, importedCount: items.length }, { status: 201 });
}
