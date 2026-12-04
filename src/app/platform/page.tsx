'use client';

import * as React from 'react';
import Link from 'next/link';
import { Activity, Building2, Database, Layers, Users } from 'lucide-react';
import { Badge, Card, CardContent, CardHeader, CardTitle, ErrorState, PageHeader, PageSkeleton, StatCard } from '@/components/ui';

interface PlatformData {
  mode: string;
  databaseDriver: string;
  metrics: {
    institutionsCount: number;
    activeInstitutionsCount: number;
    totalUsersCount: number;
    totalCoursesCount: number;
    totalEnrollmentsCount: number;
    queuedJobsCount: number;
    failedJobsCount: number;
  };
  recentJobs: Array<{ id: string; jobType: string; status: string; createdAt: string }>;
}

export default function PlatformOverviewPage() {
  const [data, setData] = React.useState<PlatformData | null>(null);
  const [error, setError] = React.useState('');

  const load = React.useCallback(async () => {
    setError('');
    try {
      const res = await fetch('/api/v1/platform');
      const d = await res.json();
      if (!res.ok) {
        setError(d.error ?? 'Failed to load platform health');
        return;
      }
      setData(d);
    } catch {
      setError('Failed to connect to platform API');
    }
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  if (error) return <ErrorState description={error} onRetry={load} />;
  if (!data) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Platform Health & Overview"
        description="Global multi-institution runtime metrics, database driver diagnostics, and background jobs."
        actions={
          <Link
            href="/platform/institutions"
            className="inline-flex h-8 items-center rounded-[var(--acedra-radius-sm)] bg-[var(--acedra-primary-interactive)] px-3 text-xs font-medium text-[var(--acedra-primary-foreground)]"
          >
            Manage Institutions
          </Link>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Institutions" value={data.metrics.institutionsCount} hint={`${data.metrics.activeInstitutionsCount} active`} icon={<Building2 className="h-4 w-4" />} />
        <StatCard label="Total Platform Users" value={data.metrics.totalUsersCount} icon={<Users className="h-4 w-4" />} />
        <StatCard label="Total Courses" value={data.metrics.totalCoursesCount} hint={`${data.metrics.totalEnrollmentsCount} enrollments`} icon={<Layers className="h-4 w-4" />} />
        <StatCard label="Deployment Mode" value={data.mode.toUpperCase()} hint={`PostgreSQL (${data.databaseDriver})`} icon={<Database className="h-4 w-4" />} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-[var(--acedra-primary-interactive)]" />
            Background Job Queue
          </CardTitle>
          <Badge variant={data.metrics.failedJobsCount > 0 ? 'warning' : 'success'}>
            {data.metrics.queuedJobsCount} queued · {data.metrics.failedJobsCount} failed
          </Badge>
        </CardHeader>
        <CardContent>
          {data.recentJobs.length === 0 ? (
            <p className="text-xs text-[var(--acedra-text-secondary)]">No background jobs queued yet.</p>
          ) : (
            <ul className="divide-y divide-[var(--acedra-border)] text-xs">
              {data.recentJobs.map((j) => (
                <li key={j.id} className="flex items-center justify-between py-2.5">
                  <span className="font-medium">{j.jobType}</span>
                  <div className="flex items-center gap-2">
                    <Badge variant={j.status === 'completed' ? 'success' : j.status === 'failed' ? 'error' : 'info'}>
                      {j.status}
                    </Badge>
                    <span className="text-[var(--acedra-text-muted)]">{new Date(j.createdAt).toLocaleString()}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
