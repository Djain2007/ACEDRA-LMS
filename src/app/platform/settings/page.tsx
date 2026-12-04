'use client';

import * as React from 'react';
import { Badge, Card, CardContent, CardHeader, CardTitle, ErrorState, Input, PageHeader, PageSkeleton, Switch } from '@/components/ui';
import { useToast } from '@/components/providers/ToastProvider';

interface SettingItem {
  key: string;
  category: string;
  label: string;
  description: string;
  valueType: string;
  value: unknown;
  isLockedHere: boolean;
}

export default function PlatformSettingsPage() {
  const { toast } = useToast();
  const [settings, setSettings] = React.useState<SettingItem[] | null>(null);
  const [error, setError] = React.useState('');

  const load = React.useCallback(async () => {
    try {
      const res = await fetch('/api/v1/settings?scopeType=platform');
      const d = await res.json();
      if (!res.ok) setError(d.error ?? 'Failed to load platform defaults');
      else setSettings(d.settings ?? []);
    } catch {
      setError('Failed to fetch global configuration');
    }
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  const update = async (key: string, value: unknown, isLocked: boolean) => {
    const res = await fetch('/api/v1/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key, scopeType: 'platform', scopeId: 'global', institutionId: null, value, isLocked }),
    });
    if (res.ok) {
      toast({ title: 'Platform default updated', variant: 'success' });
      load();
    } else {
      toast({ title: 'Update failed', variant: 'error' });
    }
  };

  if (error) return <ErrorState description={error} onRetry={load} />;
  if (!settings) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Global Configuration"
        description="Manage platform-wide default settings and optionally lock policies across all institutions."
      />
      <Card>
        <CardHeader>
          <CardTitle>Platform Defaults</CardTitle>
        </CardHeader>
        <CardContent className="divide-y divide-[var(--acedra-border)]">
          {settings.map((s) => (
            <div key={s.key} className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold">{s.label}</span>
                  <Badge variant="neutral">{s.category}</Badge>
                  {s.isLockedHere ? <Badge variant="warning">Locked</Badge> : null}
                </div>
                <p className="mt-0.5 text-xs text-[var(--acedra-text-secondary)]">{s.description}</p>
              </div>
              <div className="flex items-center gap-4">
                {s.valueType === 'boolean' ? (
                  <Switch aria-label={s.label} checked={Boolean(s.value)} onCheckedChange={(v) => update(s.key, v, s.isLockedHere)} />
                ) : (
                  <Input
                    type={s.valueType === 'number' ? 'number' : 'text'}
                    className="w-40"
                    defaultValue={String(s.value ?? '')}
                    onBlur={(e) =>
                      update(
                        s.key,
                        s.valueType === 'number' ? Number(e.target.value) : e.target.value,
                        s.isLockedHere,
                      )
                    }
                  />
                )}
                <label className="flex items-center gap-1.5 text-xs text-[var(--acedra-text-secondary)]">
                  <Switch aria-label={`Lock setting ${s.label}`} checked={s.isLockedHere} onCheckedChange={(locked) => update(s.key, s.value, locked)} />
                  Lock
                </label>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
