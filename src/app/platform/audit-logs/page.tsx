'use client';

import * as React from 'react';
import { Badge, DataTable, ErrorState, PageHeader, PageSkeleton } from '@/components/ui';

interface AuditRow {
  id: string;
  institutionId: string | null;
  actorEmail: string | null;
  action: string;
  targetType: string;
  createdAt: string;
}

export default function PlatformAuditLogsPage() {
  const [logs, setLogs] = React.useState<AuditRow[] | null>(null);
  const [error, setError] = React.useState('');

  React.useEffect(() => {
    fetch('/api/v1/audit-logs?scope=platform')
      .then((r) => r.json())
      .then((d) => setLogs(d.logs ?? []))
      .catch(() => setError('Failed to fetch global audit logs'));
  }, []);

  if (error) return <ErrorState description={error} />;
  if (!logs) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <PageHeader title="Global Audit Logs" description="Cross-platform administrative and security event log." />
      <DataTable
        data={logs}
        keyField={(l) => l.id}
        searchable
        searchFilter={(l, q) => l.action.toLowerCase().includes(q) || (l.actorEmail ?? '').toLowerCase().includes(q)}
        columns={[
          { key: 'action', header: 'Action', render: (l) => <Badge variant="primary">{l.action}</Badge> },
          { key: 'actor', header: 'Actor', render: (l) => l.actorEmail ?? 'System' },
          { key: 'inst', header: 'Tenant ID', render: (l) => l.institutionId?.slice(0, 8) ?? 'Platform' },
          { key: 'time', header: 'Timestamp', render: (l) => new Date(l.createdAt).toLocaleString() },
        ]}
      />
    </div>
  );
}
