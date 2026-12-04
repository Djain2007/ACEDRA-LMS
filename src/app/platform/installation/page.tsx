'use client';

import * as React from 'react';
import { Badge, Card, CardContent, CardHeader, CardTitle, ErrorState, PageHeader, PageSkeleton } from '@/components/ui';

export default function PlatformInstallationPage() {
  const [health, setHealth] = React.useState<{
    status: string;
    version: string;
    mode: string;
    database: { driver: string; connected: boolean };
    initialized: boolean;
    timestamp: string;
  } | null>(null);
  const [error, setError] = React.useState('');

  React.useEffect(() => {
    fetch('/api/v1/health')
      .then((r) => r.json())
      .then(setHealth)
      .catch(() => setError('Failed to load installation diagnostics'));
  }, []);

  if (error) return <ErrorState description={error} />;
  if (!health) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Installation Management"
        description="Runtime mode, database driver diagnostics, and deployment health."
      />
      <Card>
        <CardHeader>
          <CardTitle>Runtime Environment</CardTitle>
          <Badge variant={health.status === 'healthy' ? 'success' : 'error'}>{health.status}</Badge>
        </CardHeader>
        <CardContent className="space-y-3 text-xs">
          <div className="flex justify-between">
            <span className="text-[var(--acedra-text-secondary)]">Acedra Version</span>
            <span className="font-medium">{health.version}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[var(--acedra-text-secondary)]">Operating Mode</span>
            <span className="font-medium">{health.mode}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[var(--acedra-text-secondary)]">PostgreSQL Driver</span>
            <span className="font-medium">{health.database.driver}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[var(--acedra-text-secondary)]">Initialized</span>
            <span className="font-medium">{health.initialized ? 'Yes' : 'No'}</span>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
