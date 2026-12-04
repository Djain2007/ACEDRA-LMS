import Link from 'next/link';
import { CheckCircle2 } from 'lucide-react';
import { PublicShell } from '@/components/layout/PublicShell';
import { Badge, Button, Card, CardContent } from '@/components/ui';
import { getPersistedInstallationState } from '@/server/auth/tenancy';
import { getPublicPageContext } from '@/server/auth/page-context';
import { MODULE_CATALOG, MODULE_PRESETS } from '@/server/modules/registry';
import { SetupWizardClient } from './SetupWizardClient';

export const dynamic = 'force-dynamic';

export default async function SetupPage() {
  const [installState, publicCtx] = await Promise.all([
    getPersistedInstallationState(),
    getPublicPageContext().catch(() => ({
      initialized: false,
      institution: null,
      isAuthenticated: false,
      primaryPortal: 'learn' as const,
    })),
  ]);

  if (installState.initialized) {
    return (
      <PublicShell
        isAuthenticated={publicCtx.isAuthenticated}
        workspaceHref={`/${publicCtx.primaryPortal}`}
      >
        <div className="mx-auto max-w-3xl px-4 py-14 sm:px-6">
          <Badge variant="neutral">Setup Complete</Badge>
          <Card className="mt-4">
            <CardContent className="flex flex-col items-start gap-3 p-8">
              <CheckCircle2 className="h-8 w-8 text-[var(--acedra-success)]" />
              <h1 className="text-lg font-semibold text-[var(--acedra-text-primary)]">
                Acedra is already initialized
              </h1>
              <p className="text-sm text-[var(--acedra-text-secondary)]">
                This installation already has an active organization configuration. First-time setup is locked for security.
              </p>
              <div className="mt-2 flex flex-wrap gap-3">
                <Link href="/login">
                  <Button>Sign In</Button>
                </Link>
                {publicCtx.isAuthenticated ? (
                  <Link href={`/${publicCtx.primaryPortal}`}>
                    <Button variant="secondary">Open Workspace</Button>
                  </Link>
                ) : null}
              </div>
            </CardContent>
          </Card>
        </div>
      </PublicShell>
    );
  }

  return (
    <SetupWizardClient
      initialMode={installState.deploymentMode}
      moduleCatalog={MODULE_CATALOG}
      modulePresets={MODULE_PRESETS}
    />
  );
}
