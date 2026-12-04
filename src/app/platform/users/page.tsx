'use client';

import * as React from 'react';
import { Badge, DataTable, ErrorState, PageHeader, PageSkeleton } from '@/components/ui';

interface PlatformUserRow {
  id: string;
  email: string;
  displayName: string;
  status: string;
  lastLoginAt: string | null;
  createdAt: string;
}

export default function PlatformUsersPage() {
  const [users, setUsers] = React.useState<PlatformUserRow[] | null>(null);
  const [error, setError] = React.useState('');

  const load = React.useCallback(async () => {
    try {
      const res = await fetch('/api/v1/platform');
      const d = await res.json();
      if (!res.ok) setError(d.error ?? 'Failed to load platform operators');
      else setUsers(d.platformUsers ?? []);
    } catch {
      setError('Failed to fetch platform users');
    }
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  if (error) return <ErrorState description={error} onRetry={load} />;
  if (!users) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Platform Users"
        description="Global platform super administrators, administrators, and support operators."
      />
      <DataTable
        data={users}
        keyField={(u) => u.id}
        searchable
        searchFilter={(u, q) => u.email.toLowerCase().includes(q) || u.displayName.toLowerCase().includes(q)}
        columns={[
          { key: 'name', header: 'Name', render: (u) => <span className="font-medium">{u.displayName}</span> },
          { key: 'email', header: 'Email', render: (u) => u.email },
          { key: 'status', header: 'Status', render: (u) => <Badge variant="success">{u.status}</Badge> },
          {
            key: 'lastLogin',
            header: 'Last Login',
            render: (u) => (u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString() : 'Never'),
          },
        ]}
      />
    </div>
  );
}
