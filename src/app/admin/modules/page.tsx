'use client';

import * as React from 'react';
import { Layers } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  ErrorState,
  PageHeader,
  PageSkeleton,
  Switch,
} from '@/components/ui';
import { useToast } from '@/components/providers/ToastProvider';

interface ModuleItem {
  key: string;
  name: string;
  category: string;
  description: string;
  isCore?: boolean;
  dependsOn: string[];
  enabled: boolean;
}

interface PresetItem {
  label: string;
  description: string;
  keys: string[];
}

export default function AdminModulesPage() {
  const { toast } = useToast();
  const [modules, setModules] = React.useState<ModuleItem[] | null>(null);
  const [presets, setPresets] = React.useState<Record<string, PresetItem>>({});
  const [error, setError] = React.useState('');

  const load = React.useCallback(async () => {
    try {
      const res = await fetch('/api/v1/modules');
      const d = await res.json();
      if (!res.ok) setError(d.error ?? 'Failed to load modules');
      else {
        setModules(d.modules ?? []);
        setPresets(d.presets ?? {});
      }
    } catch {
      setError('Network error loading modules');
    }
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  const toggleModule = async (mod: ModuleItem, enabled: boolean) => {
    const res = await fetch('/api/v1/modules', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'toggle', moduleKey: mod.key, enabled }),
    });
    const d = await res.json();
    if (!res.ok) {
      toast({ title: 'Dependency check', description: d.error, variant: 'warning' });
      return;
    }
    toast({ title: `${mod.name} ${enabled ? 'enabled' : 'disabled'}`, variant: 'success' });
    load();
  };

  const applyPreset = async (presetKey: string) => {
    const res = await fetch('/api/v1/modules', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'apply_preset', preset: presetKey }),
    });
    if (res.ok) {
      toast({ title: `Applied "${presets[presetKey]?.label}" preset`, variant: 'success' });
      load();
    }
  };

  if (error) return <ErrorState description={error} onRetry={load} />;
  if (!modules) return <PageSkeleton />;

  const byCategory = new Map<string, ModuleItem[]>();
  for (const m of modules) {
    const arr = byCategory.get(m.category) ?? [];
    arr.push(m);
    byCategory.set(m.category, arr);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Features & Modules"
        description="Enable or disable optional LMS capabilities for your institution. Disabling a module hides its navigation and preserves all existing data."
      />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-[var(--acedra-primary-interactive)]" />
            Institutional Presets
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {Object.entries(presets).map(([key, p]) => (
            <Button key={key} variant="outline" size="sm" onClick={() => applyPreset(key)} title={p.description}>
              {p.label}
            </Button>
          ))}
        </CardContent>
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        {Array.from(byCategory.entries()).map(([cat, list]) => (
          <Card key={cat}>
            <CardHeader>
              <CardTitle>{cat}</CardTitle>
              <Badge variant="neutral">
                {list.filter((m) => m.enabled).length}/{list.length} active
              </Badge>
            </CardHeader>
            <CardContent className="divide-y divide-[var(--acedra-border)]">
              {list.map((m) => (
                <div key={m.key} className="flex items-start justify-between gap-4 py-3 first:pt-0 last:pb-0">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-semibold text-[var(--acedra-text-primary)]">{m.name}</span>
                      {m.isCore ? <Badge variant="primary">Core</Badge> : null}
                    </div>
                    <p className="text-xs text-[var(--acedra-text-secondary)]">{m.description}</p>
                    {m.dependsOn.length > 0 ? (
                      <p className="text-[11px] text-[var(--acedra-text-muted)]">
                        Requires: {m.dependsOn.join(', ')}
                      </p>
                    ) : null}
                  </div>
                  <Switch
                    checked={m.enabled}
                    disabled={m.isCore}
                    onCheckedChange={(v) => toggleModule(m, v)}
                    aria-label={`Toggle ${m.name}`}
                  />
                </div>
              ))}
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
