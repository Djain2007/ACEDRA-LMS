'use client';

import * as React from 'react';
import { DataTable, ErrorState, PageHeader, PageSkeleton, Badge } from '@/components/ui';

interface AuditRow {
  id: string;
  actorEmail: string | null;
  actorName: string | null;
  action: string;
  targetType: string;
  targetId: string | null;
  ipAddress: string | null;
  createdAt: string;
}

export default function AdminAuditLogsPage() {
  const [logs, setLogs] = React.useState<AuditRow[] | null>(null);
  const [error, setError] = React.useState('');

  const load = React.useCallback(async () => {
    setError('');
    try {
      const res = await fetch('/api/v1/audit-logs');
      const d = await res.json();
      if (!res.ok) {
        setError(d.error ?? 'Failed to load audit logs');
        return;
      }
      setLogs(d.logs ?? []);
    } catch {
      setError('Network error loading audit logs');
    }
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  if (error) return <ErrorState description={error} onRetry={load} />;
  if (!logs) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Audit Logs"
        description="Immutable security, permission, and administrative event trail for your institution."
      />

      <DataTable
        data={logs}
        keyField={(l) => l.id}
        searchable
        searchPlaceholder="Filter by action, actor, or target..."
        searchFilter={(l, q) =>
          l.action.toLowerCase().includes(q) ||
          (l.actorEmail ?? '').toLowerCase().includes(q) ||
          l.targetType.toLowerCase().includes(q)
        }
        emptyTitle="No audit events recorded"
        emptyDescription="Administrative and authentication actions will appear here automatically."
        columns={[
          {
            key: 'action',
            header: 'Action',
            render: (l) => <Badge variant="primary">{l.action}</Badge>,
          },
          {
            key: 'actor',
            header: 'Actor',
            render: (l) => (
              <span className="text-xs">
                {l.actorName ? `${l.actorName} (${l.actorEmail})` : 'System'}
              </span>
            ),
          },
          {
            key: 'target',
            header: 'Target',
            render: (l) => (
              <span className="text-xs text-[var(--acedra-text-secondary)]">
                {l.targetType} {l.targetId ? `· ${l.targetId.slice(0, 8)}` : ''}
              </span>
            ),
          },
          {
            key: 'ip',
            header: 'IP Address',
            render: (l) => <span className="text-xs text-[var(--acedra-text-muted)]">{l.ipAddress ?? '—'}</span>,
          },
          {
            key: 'time',
            header: 'Timestamp',
            render: (l) => <span className="text-xs">{new Date(l.createdAt).toLocaleString()}</span>,
          },
        ]}
      />
    </div>
  );
}
