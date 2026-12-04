import Link from 'next/link';
import { and, eq, isNull } from 'drizzle-orm';
import { PublicShell } from '@/components/layout/PublicShell';
import { getPublicPageContext } from '@/server/auth/page-context';
import { getSettingValue } from '@/server/config/settings';
import { getDb } from '@/server/db';
import { courses } from '@/server/db/schema';
import { Card, CardContent } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { BookOpen } from 'lucide-react';

export const dynamic = 'force-dynamic';

export default async function PublicCatalogPage() {
  const ctx = await getPublicPageContext();
  const catalogEnabled = ctx.institution
    ? await getSettingValue<boolean>('catalog.public_enabled', { institutionId: ctx.institution.id }, true)
    : true;

  if (!catalogEnabled) {
    return (
      <PublicShell catalogEnabled={false} isAuthenticated={ctx.isAuthenticated} workspaceHref={`/${ctx.primaryPortal}`}>
        <div className="mx-auto max-w-4xl px-4 py-14 sm:px-6">
          <EmptyState
            title="Public catalog is disabled"
            description="This institution requires authentication to view available courses."
            action={
              <Link
                href="/login"
                className="inline-flex h-9 items-center rounded-[var(--acedra-radius-sm)] bg-[var(--acedra-primary-interactive)] px-4 text-xs font-medium text-[var(--acedra-primary-foreground)]"
              >
                Sign in
              </Link>
            }
          />
        </div>
      </PublicShell>
    );
  }

  const db = getDb();
  const publicCourses = ctx.institution
    ? await db
        .select()
        .from(courses)
        .where(
          and(
            eq(courses.institutionId, ctx.institution.id),
            eq(courses.status, 'published'),
            eq(courses.visibility, 'public'),
            isNull(courses.deletedAt),
          ),
        )
    : [];

  return (
    <PublicShell catalogEnabled isAuthenticated={ctx.isAuthenticated} workspaceHref={`/${ctx.primaryPortal}`}>
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <div className="mb-8">
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--acedra-text-primary)]">
            Course Catalog
          </h1>
          <p className="mt-1 text-sm text-[var(--acedra-text-secondary)]">
            Published public courses offered by {ctx.institution?.branding.displayName ?? 'this institution'}.
          </p>
        </div>

        {publicCourses.length === 0 ? (
          <EmptyState
            icon={<BookOpen className="h-5 w-5" />}
            title="No public courses published yet"
            description="Courses published with public visibility will appear here automatically."
          />
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {publicCourses.map((course) => (
              <Card key={course.id} className="flex flex-col justify-between">
                <CardContent className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[var(--acedra-text-secondary)]">{course.code}</span>
                    <Badge variant="primary">{course.difficulty}</Badge>
                  </div>
                  <h2 className="text-base font-semibold text-[var(--acedra-text-primary)]">{course.title}</h2>
                  <p className="text-xs text-[var(--acedra-text-secondary)] line-clamp-3">
                    {course.shortDescription ?? 'Structured course curriculum with lessons and assessments.'}
                  </p>
                  <div className="pt-2">
                    <Link
                      href={ctx.isAuthenticated ? `/learn/courses/${course.id}` : '/login'}
                      className="text-xs font-medium text-[var(--acedra-primary-interactive)] hover:underline"
                    >
                      {ctx.isAuthenticated ? 'Open course →' : 'Sign in to enroll →'}
                    </Link>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    </PublicShell>
  );
}
