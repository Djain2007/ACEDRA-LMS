'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  ErrorState,
  Input,
  PageHeader,
  PageSkeleton,
  Switch,
} from '@/components/ui';
import { useToast } from '@/components/providers/ToastProvider';

interface SettingItem {
  key: string;
  category: string;
  label: string;
  description: string;
  valueType: string;
  value: unknown;
  inheritedValue: unknown;
  source: string;
  isOverridden: boolean;
  lockedByParent: boolean;
}

export default function AdminSettingsPage() {
  const router = useRouter();
  const { toast } = useToast();
  const [settings, setSettings] = React.useState<SettingItem[] | null>(null);
  const [installInfo, setInstallInfo] = React.useState<{ mode: string; isDemoSeeded: boolean } | null>(null);
  const [resetPhrase, setResetPhrase] = React.useState('');
  const [resettingDemo, setResettingDemo] = React.useState(false);
  const [error, setError] = React.useState('');

  const load = React.useCallback(async () => {
    setError('');
    try {
      const [res, healthRes] = await Promise.all([
        fetch('/api/v1/settings?scopeType=institution'),
        fetch('/api/v1/health'),
      ]);
      const d = await res.json();
      if (!res.ok) {
        setError(d.error ?? 'Failed to load settings');
        return;
      }
      setSettings(d.settings ?? []);
      if (healthRes.ok) {
        const h = await healthRes.json();
        setInstallInfo({ mode: h.mode ?? 'single', isDemoSeeded: Boolean(h.isDemoSeeded) });
      }
    } catch {
      setError('Failed to fetch institutional settings');
    }
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  const saveSetting = async (key: string, value: unknown, resetToInherited = false) => {
    const res = await fetch('/api/v1/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        key,
        scopeType: 'institution',
        scopeId: 'self',
        value,
        resetToInherited,
      }),
    });
    if (res.ok) {
      toast({ title: resetToInherited ? 'Reset to platform default' : 'Setting saved', variant: 'success' });
      load();
    } else {
      const d = await res.json();
      toast({ title: 'Update failed', description: d.error, variant: 'error' });
    }
  };

  const handleResetDemo = async () => {
    setResettingDemo(true);
    try {
      const res = await fetch('/api/v1/admin/demo-reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirmPhrase: resetPhrase.trim() }),
      });
      const d = await res.json();
      if (!res.ok) {
        toast({ title: 'Demo reset failed', description: d.error, variant: 'error' });
        setResettingDemo(false);
        return;
      }
      toast({
        title: 'Demo data removed',
        description: d.setupRequired ? 'Installation cleared for fresh setup.' : 'Demo institutions removed safely.',
        variant: 'success',
      });
      router.push(d.setupRequired ? '/setup' : '/admin');
      router.refresh();
    } catch {
      toast({ title: 'Network error during demo reset', variant: 'error' });
      setResettingDemo(false);
    }
  };

  if (error) return <ErrorState description={error} onRetry={load} />;
  if (!settings) return <PageSkeleton />;

  const byCategory = new Map<string, SettingItem[]>();
  for (const s of settings) {
    const arr = byCategory.get(s.category) ?? [];
    arr.push(s);
    byCategory.set(s.category, arr);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="System Settings"
        description="Centralized institutional configuration with full visibility into inherited defaults vs. local overrides."
      />

      {installInfo ? (
        <Card>
          <CardHeader>
            <CardTitle>Installation Deployment &amp; Demo Status</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="text-xs text-[var(--acedra-text-secondary)]">Deployment Mode:</span>
                <Badge variant="primary">
                  {installInfo.mode === 'multi' ? 'Multi-Institution' : 'Single Institution'}
                </Badge>
                <Badge variant={installInfo.isDemoSeeded ? 'warning' : 'success'}>
                  {installInfo.isDemoSeeded ? 'Demo Sample Data Present' : 'Clean Production State'}
                </Badge>
              </div>
            </div>
            {installInfo.isDemoSeeded ? (
              <div className="rounded-[var(--acedra-radius-md)] border border-[var(--acedra-warning)]/40 bg-[var(--acedra-warning-bg)] p-4">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--acedra-warning)]" />
                  <div className="flex-1 space-y-2">
                    <p className="text-xs font-semibold text-[var(--acedra-text-primary)]">
                      Reset Demo Data
                    </p>
                    <p className="text-xs text-[var(--acedra-text-secondary)]">
                      Safely removes only demo-tagged institutions and sample records without touching real institutional data.
                      Type <code className="rounded bg-black/10 px-1 font-mono">RESET DEMO DATA</code> to confirm.
                    </p>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <Input
                        value={resetPhrase}
                        onChange={(e) => setResetPhrase(e.target.value)}
                        placeholder="RESET DEMO DATA"
                        className="w-56"
                      />
                      <Button
                        variant="danger"
                        size="sm"
                        loading={resettingDemo}
                        disabled={resetPhrase.trim() !== 'RESET DEMO DATA'}
                        onClick={handleResetDemo}
                      >
                        Reset Demo Data
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {Array.from(byCategory.entries()).map(([category, items]) => (
        <Card key={category}>
          <CardHeader>
            <CardTitle>{category}</CardTitle>
          </CardHeader>
          <CardContent className="divide-y divide-[var(--acedra-border)]">
            {items.map((s) => (
              <div
                key={s.key}
                className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="max-w-xl">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-semibold text-[var(--acedra-text-primary)]">{s.label}</span>
                    <Badge variant={s.isOverridden ? 'primary' : 'neutral'}>
                      {s.isOverridden ? 'Institution Override' : `Inherited (${s.source})`}
                    </Badge>
                    {s.lockedByParent ? <Badge variant="warning">Locked by Platform</Badge> : null}
                  </div>
                  <p className="mt-1 text-xs text-[var(--acedra-text-secondary)]">{s.description}</p>
                </div>

                <div className="flex items-center gap-2">
                  {s.valueType === 'boolean' ? (
                    <Switch
                      aria-label={s.label}
                      checked={Boolean(s.value)}
                      disabled={s.lockedByParent}
                      onCheckedChange={(checked) => saveSetting(s.key, checked)}
                    />
                  ) : (
                    <Input
                      type={s.valueType === 'number' ? 'number' : 'text'}
                      className="w-48"
                      defaultValue={String(s.value ?? '')}
                      disabled={s.lockedByParent}
                      onBlur={(e) =>
                        saveSetting(
                          s.key,
                          s.valueType === 'number' ? Number(e.target.value) : e.target.value,
                        )
                      }
                    />
                  )}
                  {s.isOverridden && !s.lockedByParent ? (
                    <Button
                      variant="ghost"
                      size="icon"
                      title="Reset to inherited default"
                      onClick={() => saveSetting(s.key, s.inheritedValue, true)}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                    </Button>
                  ) : null}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
