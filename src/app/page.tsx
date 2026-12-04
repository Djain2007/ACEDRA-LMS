import Link from 'next/link';
import { ArrowRight, BookOpen, CheckCircle2, Layers, Lock, ShieldCheck, Sliders } from 'lucide-react';
import { PublicShell } from '@/components/layout/PublicShell';
import { getPublicPageContext } from '@/server/auth/page-context';
import { getSettingValue } from '@/server/config/settings';
import { Card, CardContent } from '@/components/ui/Card';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const ctx = await getPublicPageContext();
  const catalogEnabled = ctx.institution
    ? await getSettingValue<boolean>('catalog.public_enabled', { institutionId: ctx.institution.id }, true)
    : true;

  const instName = ctx.institution?.branding.displayName ?? 'Acedra';
  const headline =
    ctx.institution?.branding.homepageHeadline ?? 'Learning infrastructure, built for everyone.';
  const subtitle =
    ctx.institution?.branding.homepageSubtitle ??
    'A complete, institution-independent Learning Management System engineered for universities, schools, coaching institutes, and corporate academies.';

  return (
    <PublicShell catalogEnabled={catalogEnabled} isAuthenticated={ctx.isAuthenticated} workspaceHref={`/${ctx.primaryPortal}`}>
      {/* Hero */}
      <section className="border-b border-[var(--acedra-border)] bg-[var(--acedra-surface)]">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
          <div className="max-w-3xl">
            <span className="inline-flex items-center gap-1.5 rounded-[var(--acedra-radius-sm)] border border-[var(--acedra-border)] bg-[var(--acedra-surface-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--acedra-text-secondary)]">
              <ShieldCheck className="h-3.5 w-3.5 text-[var(--acedra-primary-interactive)]" />
              Open-Source & Self-Hostable LMS
            </span>
            <h1 className="mt-4 text-3xl font-semibold tracking-tight text-[var(--acedra-text-primary)] sm:text-4xl">
              {headline}
            </h1>
            <p className="mt-4 text-base leading-7 text-[var(--acedra-text-secondary)]">{subtitle}</p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              {!ctx.initialized ? (
                <Link
                  href="/setup"
                  className="inline-flex h-10 items-center gap-2 rounded-[var(--acedra-radius-sm)] bg-[var(--acedra-primary-interactive)] px-5 text-sm font-medium text-[var(--acedra-primary-foreground)] hover:bg-[var(--acedra-primary-hover)] transition-colors"
                >
                  Initialize Installation
                  <ArrowRight className="h-4 w-4" />
                </Link>
              ) : ctx.isAuthenticated ? (
                <Link
                  href={`/${ctx.primaryPortal}`}
                  className="inline-flex h-10 items-center gap-2 rounded-[var(--acedra-radius-sm)] bg-[var(--acedra-primary-interactive)] px-5 text-sm font-medium text-[var(--acedra-primary-foreground)] hover:bg-[var(--acedra-primary-hover)] transition-colors"
                >
                  Go to {instName} Workspace
                  <ArrowRight className="h-4 w-4" />
                </Link>
              ) : (
                <>
                  <Link
                    href="/login"
                    className="inline-flex h-10 items-center gap-2 rounded-[var(--acedra-radius-sm)] bg-[var(--acedra-primary-interactive)] px-5 text-sm font-medium text-[var(--acedra-primary-foreground)] hover:bg-[var(--acedra-primary-hover)] transition-colors"
                  >
                    Sign in to {instName}
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                  {catalogEnabled ? (
                    <Link
                      href="/catalog"
                      className="inline-flex h-10 items-center rounded-[var(--acedra-radius-sm)] border border-[var(--acedra-border)] bg-[var(--acedra-surface)] px-5 text-sm font-medium text-[var(--acedra-text-primary)] hover:bg-[var(--acedra-surface-subtle)] transition-colors"
                    >
                      Browse Catalog
                    </Link>
                  ) : null}
                </>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Core pillars */}
      <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
        <div className="grid gap-5 md:grid-cols-3">
          <Card>
            <CardContent className="space-y-2.5">
              <Layers className="h-5 w-5 text-[var(--acedra-primary-interactive)]" />
              <h2 className="text-sm font-semibold text-[var(--acedra-text-primary)]">
                Institution-Independent Architecture
              </h2>
              <p className="text-xs leading-5 text-[var(--acedra-text-secondary)]">
                Define your own hierarchy — Campus, Faculty, Department, Division, or Batch — and customize terminology without touching code.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="space-y-2.5">
              <BookOpen className="h-5 w-5 text-[var(--acedra-primary-interactive)]" />
              <h2 className="text-sm font-semibold text-[var(--acedra-text-primary)]">
                Authoring Studio & Assessment Engine
              </h2>
              <p className="text-xs leading-5 text-[var(--acedra-text-secondary)]">
                Drag-and-drop modules, 15 content types, rubrics, 11 quiz question types, weighted gradebooks, attendance, and verifiable certificates.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="space-y-2.5">
              <Lock className="h-5 w-5 text-[var(--acedra-primary-interactive)]" />
              <h2 className="text-sm font-semibold text-[var(--acedra-text-primary)]">
                Data Sovereignty & Multi-Tenancy
              </h2>
              <p className="text-xs leading-5 text-[var(--acedra-text-secondary)]">
                Deploy standalone for a single institution or multi-tenant across organizations with strict PostgreSQL isolation and granular RBAC.
              </p>
            </CardContent>
          </Card>
        </div>

        <div className="mt-10 rounded-[var(--acedra-radius-md)] border border-[var(--acedra-border)] bg-[var(--acedra-surface)] p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-sm font-semibold text-[var(--acedra-text-primary)]">
                Built around Open Educational Standards
              </h3>
              <p className="mt-1 text-xs text-[var(--acedra-text-secondary)]">
                Designed for portability across OneRoster 1.2 CSV, QTI 3.0 XML, Common Cartridge 1.4, LTI 1.3, SCORM 1.2/2004, and Open Badges 3.0.
              </p>
            </div>
            <div className="flex flex-wrap gap-2 text-xs text-[var(--acedra-text-secondary)]">
              <span className="inline-flex items-center gap-1 rounded border border-[var(--acedra-border)] px-2.5 py-1">
                <CheckCircle2 className="h-3.5 w-3.5 text-[var(--acedra-success)]" />
                LTI 1.3
              </span>
              <span className="inline-flex items-center gap-1 rounded border border-[var(--acedra-border)] px-2.5 py-1">
                <CheckCircle2 className="h-3.5 w-3.5 text-[var(--acedra-success)]" />
                QTI 3.0
              </span>
              <span className="inline-flex items-center gap-1 rounded border border-[var(--acedra-border)] px-2.5 py-1">
                <Sliders className="h-3.5 w-3.5 text-[var(--acedra-primary-interactive)]" />
                OneRoster 1.2
              </span>
            </div>
          </div>
        </div>
      </section>
    </PublicShell>
  );
}
