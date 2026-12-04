'use client';

import * as React from 'react';
import Link from 'next/link';
import { Bell, CheckCheck } from 'lucide-react';
import { Badge, Button, Card, CardContent, EmptyState, ErrorState, PageHeader, PageSkeleton } from '@/components/ui';

interface NotificationRow {
  id: string;
  category: string;
  title: string;
  body: string;
  linkUrl: string | null;
  isRead: boolean;
  createdAt: string;
}

export default function StudentNotificationsPage() {
  const [items, setItems] = React.useState<NotificationRow[] | null>(null);
  const [error, setError] = React.useState('');

  const load = React.useCallback(async () => {
    try {
      const res = await fetch('/api/v1/notifications');
      const d = await res.json();
      if (!res.ok) setError(d.error ?? 'Failed to load notifications');
      else setItems(d.notifications ?? []);
    } catch {
      setError('Network error loading notifications');
    }
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  const markAll = async () => {
    await fetch('/api/v1/notifications', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ markAllRead: true }),
    });
    load();
  };

  if (error) return <ErrorState description={error} onRetry={load} />;
  if (!items) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notifications"
        description="In-app alerts for grades, assignments, discussions, attendance, and certificates."
        actions={
          <Button variant="outline" size="sm" onClick={markAll} disabled={items.every((i) => i.isRead)}>
            <CheckCheck className="h-4 w-4" />
            Mark All Read
          </Button>
        }
      />

      {items.length === 0 ? (
        <EmptyState icon={<Bell className="h-5 w-5" />} title="All caught up" description="You have no notifications." />
      ) : (
        <Card>
          <CardContent className="divide-y divide-[var(--acedra-border)] p-0">
            {items.map((n) => (
              <div key={n.id} className="flex items-start justify-between gap-4 px-5 py-4 text-xs">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Badge variant={n.isRead ? 'neutral' : 'primary'}>{n.category}</Badge>
                    <span className="font-semibold text-[var(--acedra-text-primary)]">{n.title}</span>
                  </div>
                  <p className="text-[var(--acedra-text-secondary)]">{n.body}</p>
                  {n.linkUrl ? (
                    <Link href={n.linkUrl} className="inline-block text-[var(--acedra-primary-interactive)] hover:underline">
                      Open →
                    </Link>
                  ) : null}
                </div>
                <span className="text-[11px] text-[var(--acedra-text-muted)] shrink-0">
                  {new Date(n.createdAt).toLocaleString()}
                </span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
