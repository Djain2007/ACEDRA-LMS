import { PublicShell } from '@/components/layout/PublicShell';
import { getPublicPageContext } from '@/server/auth/page-context';
import { Card, CardContent } from '@/components/ui/Card';

export const dynamic = 'force-dynamic';

export default async function AboutPage() {
  const ctx = await getPublicPageContext();
  const name = ctx.institution?.branding.displayName ?? 'Acedra';

  return (
    <PublicShell isAuthenticated={ctx.isAuthenticated} workspaceHref={`/${ctx.primaryPortal}`}>
      <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--acedra-text-primary)]">
            About {name}
          </h1>
          <p className="mt-2 text-sm text-[var(--acedra-text-secondary)]">
            {ctx.institution?.branding.tagline ?? 'Learning infrastructure, built for everyone.'}
          </p>
        </div>

        <Card>
          <CardContent className="space-y-4 text-sm leading-6 text-[var(--acedra-text-secondary)]">
            <p>
              Acedra is an open-source, self-hostable Learning Management System designed to replace fragmented legacy tooling with a calm, consistent, institution-independent platform.
            </p>
            <p>
              Organizations retain complete sovereignty over their PostgreSQL databases, object storage, authentication providers, branding tokens, academic calendars, and learner records — whether deployed for a single institution or operated as a multi-tenant platform.
            </p>
          </CardContent>
        </Card>
      </div>
    </PublicShell>
  );
}
