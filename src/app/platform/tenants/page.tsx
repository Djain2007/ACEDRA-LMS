'use client';

import * as React from 'react';
import { Badge, Card, CardContent, CardHeader, CardTitle, ErrorState, PageHeader, PageSkeleton, Switch } from '@/components/ui';
import { useToast } from '@/components/providers/ToastProvider';

interface InstRow {
  id: string;
  name: string;
  slug: string;
  status: string;
  maintenanceMode: boolean;
  customDomain: string | null;
}

export default function PlatformTenantsPage() {
  const { toast } = useToast();
  const [institutions, setInstitutions] = React.useState<InstRow[] | null>(null);
  const [error, setError] = React.useState('');

  const load = React.useCallback(async () => {
    try {
      const res = await fetch('/api/v1/institutions');
      const d = await res.json();
      if (!res.ok) setError(d.error ?? 'Failed to load tenants');
      else setInstitutions(d.institutions ?? []);
    } catch {
      setError('Failed to fetch tenants');
    }
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  const toggleMaintenance = async (inst: InstRow, next: boolean) => {
    const res = await fetch('/api/v1/institutions', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: inst.id, maintenanceMode: next }),
    });
    if (res.ok) {
      toast({ title: `Maintenance mode ${next ? 'enabled' : 'disabled'} for ${inst.name}`, variant: 'success' });
      load();
    }
  };

  if (error) return <ErrorState description={error} onRetry={load} />;
  if (!institutions) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Tenant Management"
        description="Configure tenant isolation status, custom domains, and per-tenant maintenance windows."
      />
      <div className="grid gap-4 md:grid-cols-2">
        {institutions.map((inst) => (
          <Card key={inst.id}>
            <CardHeader>
              <div>
                <CardTitle>{inst.name}</CardTitle>
                <p className="text-xs text-[var(--acedra-text-secondary)]">
                  Slug: {inst.slug} {inst.customDomain ? `· ${inst.customDomain}` : ''}
                </p>
              </div>
              <Badge variant={inst.status === 'active' ? 'success' : 'error'}>{inst.status}</Badge>
            </CardHeader>
            <CardContent className="flex items-center justify-between text-xs">
              <div>
                <p className="font-medium text-[var(--acedra-text-primary)]">Maintenance Mode</p>
                <p className="text-[var(--acedra-text-secondary)]">Temporarily restrict tenant access during upgrades.</p>
              </div>
              <Switch
                aria-label={`Maintenance mode for ${inst.name}`}
                checked={inst.maintenanceMode}
                onCheckedChange={(checked) => toggleMaintenance(inst, checked)}
              />
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
