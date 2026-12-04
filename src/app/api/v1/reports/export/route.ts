import { NextResponse, type NextRequest } from 'next/server';
import { eq, isNull, and } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { courses, enrollments, users } from '@/server/db/schema';
import { requirePermission, resolveTargetInstitutionId } from '@/server/auth/rbac';
import { requireModuleEnabled } from '@/server/modules/registry';
import { escapeCsvCell, escapeHtmlText } from '@/server/security/sanitize';

export async function GET(req: NextRequest) {
  const auth = await requirePermission(req, 'reports.export');
  if (!auth.ok) return auth.response;

  const target = resolveTargetInstitutionId(auth.session);
  if (!target.ok) return target.response;

  const modBlocked = await requireModuleEnabled(target.institutionId, 'reports');
  if (modBlocked) return modBlocked;

  const format = req.nextUrl.searchParams.get('format') ?? 'csv';
  const db = getDb();

  const [instCourses, instEnrollments, instUsers] = await Promise.all([
    db.select().from(courses).where(and(eq(courses.institutionId, target.institutionId), isNull(courses.deletedAt))),
    db.select().from(enrollments).where(eq(enrollments.institutionId, target.institutionId)),
    db.select({ id: users.id, displayName: users.displayName, email: users.email }).from(users).where(eq(users.institutionId, target.institutionId)),
  ]);

  const userMap = new Map(instUsers.map((u) => [u.id, u]));
  const courseMap = new Map(instCourses.map((c) => [c.id, c]));

  if (format === 'html') {
    const tableRows = instEnrollments
      .map((e) => {
        const u = userMap.get(e.userId);
        const c = courseMap.get(e.courseId);
        return `<tr><td>${escapeHtmlText(u?.displayName ?? '')}</td><td>${escapeHtmlText(u?.email ?? '')}</td><td>${escapeHtmlText(c?.code ?? '')} ${escapeHtmlText(c?.title ?? '')}</td><td>${escapeHtmlText(e.status)}</td><td>${escapeHtmlText(e.progressPercent)}%</td></tr>`;
      })
      .join('');

    const html = `<!doctype html><html><head><meta charset="utf-8"><title>Acedra Enrollment &amp; Completion Report</title>
<style>body{font-family:Inter,sans-serif;padding:32px;color:#202938}table{width:100%;border-collapse:collapse;margin-top:16px}th,td{border:1px solid #e5e9f0;padding:8px;font-size:12px;text-align:left}th{background:#f7f8fa}</style>
</head><body><h1>Institutional Enrollment &amp; Completion Report</h1><p>Generated ${escapeHtmlText(new Date().toISOString())}</p>
<table><thead><tr><th>Learner</th><th>Email</th><th>Course</th><th>Status</th><th>Progress</th></tr></thead><tbody>${tableRows}</tbody></table>
<script>window.print && setTimeout(() => window.print(), 300);</script></body></html>`;

    return new NextResponse(html, {
      status: 200,
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    });
  }

  const header = 'Learner,Email,Course Code,Course Title,Status,Progress Percent';
  const lines = instEnrollments.map((e) => {
    const u = userMap.get(e.userId);
    const c = courseMap.get(e.courseId);
    return [
      escapeCsvCell(u?.displayName ?? ''),
      escapeCsvCell(u?.email ?? ''),
      escapeCsvCell(c?.code ?? ''),
      escapeCsvCell(c?.title ?? ''),
      escapeCsvCell(e.status),
      escapeCsvCell(e.progressPercent),
    ].join(',');
  });

  return new NextResponse([header, ...lines].join('\n'), {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="acedra-institutional-report.csv"',
    },
  });
}
