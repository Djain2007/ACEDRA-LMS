import { PublicShell } from '@/components/layout/PublicShell';
import { getPublicPageContext } from '@/server/auth/page-context';
import { Card, CardContent } from '@/components/ui/Card';
import { Award, BarChart3, BookOpen, Lock, Puzzle, Users } from 'lucide-react';

export const dynamic = 'force-dynamic';

const FEATURES = [
  {
    icon: Users,
    title: 'Granular RBAC & Role Inheritance',
    desc: '20 default role templates across platform, institution, teaching, and learning tiers, plus custom role builder and scoped assignments.',
  },
  {
    icon: BookOpen,
    title: 'Drag-and-Drop Course Studio',
    desc: 'Organize sections and 15 activity types with autosave, versioning, prerequisites, drip schedules, and student preview mode.',
  },
  {
    icon: BarChart3,
    title: 'Real Event-Driven Analytics',
    desc: 'Institution, course, and learner analytics computed strictly from persisted enrollment, gradebook, attendance, and learning event records.',
  },
  {
    icon: Award,
    title: 'Certificates & Open Badges',
    desc: 'Customizable completion templates, automatic issuance, revocation, public verification URLs, and Open Badges 3.0 JSON-LD export.',
  },
  {
    icon: Puzzle,
    title: 'Manifest-Driven Plugin SDK',
    desc: 'Toggle storage, SMTP, QR attendance, SCORM, LTI 1.3, and standards adapters safely without executing untrusted dynamic code.',
  },
  {
    icon: Lock,
    title: 'Enterprise Security & Governance',
    desc: 'Scrypt hashing, AES-256-GCM secret encryption, TOTP MFA, session revocation, rate limiting, and immutable audit trails.',
  },
];

export default async function FeaturesPage() {
  const ctx = await getPublicPageContext();

  return (
    <PublicShell isAuthenticated={ctx.isAuthenticated} workspaceHref={`/${ctx.primaryPortal}`}>
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <div className="max-w-2xl">
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--acedra-text-primary)]">
            Platform Capabilities
          </h1>
          <p className="mt-2 text-sm text-[var(--acedra-text-secondary)]">
            Every subsystem in Acedra is built to support universities, schools, coaching centers, and enterprise training teams without source modifications.
          </p>
        </div>

        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => {
            const Icon = f.icon;
            return (
              <Card key={f.title}>
                <CardContent className="space-y-2.5">
                  <Icon className="h-5 w-5 text-[var(--acedra-primary-interactive)]" />
                  <h2 className="text-sm font-semibold text-[var(--acedra-text-primary)]">{f.title}</h2>
                  <p className="text-xs leading-5 text-[var(--acedra-text-secondary)]">{f.desc}</p>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>
    </PublicShell>
  );
}
