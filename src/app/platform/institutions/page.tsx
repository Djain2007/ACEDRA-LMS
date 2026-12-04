'use client';

import * as React from 'react';
import { Plus } from 'lucide-react';
import {
  Badge,
  Button,
  DataTable,
  Dialog,
  DialogContent,
  ErrorState,
  FormField,
  Input,
  PageHeader,
  PageSkeleton,
  Select,
} from '@/components/ui';
import { useToast } from '@/components/providers/ToastProvider';

interface InstRow {
  id: string;
  name: string;
  slug: string;
  institutionType: string;
  status: string;
  customDomain: string | null;
  createdAt: string;
}

export default function PlatformInstitutionsPage() {
  const { toast } = useToast();
  const [list, setList] = React.useState<InstRow[] | null>(null);
  const [error, setError] = React.useState('');
  const [open, setOpen] = React.useState(false);

  const [name, setName] = React.useState('');
  const [slug, setSlug] = React.useState('');
  const [instType, setInstType] = React.useState('organization');
  const [ownerEmail, setOwnerEmail] = React.useState('');
  const [ownerPassword, setOwnerPassword] = React.useState('');
  const [saving, setSaving] = React.useState(false);

  const load = React.useCallback(async () => {
    setError('');
    try {
      const res = await fetch('/api/v1/institutions');
      const d = await res.json();
      if (!res.ok) {
        setError(d.error ?? 'Failed to load institutions');
        return;
      }
      setList(d.institutions ?? []);
    } catch {
      setError('Network error loading institutions');
    }
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const res = await fetch('/api/v1/institutions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name,
        slug,
        institutionType: instType,
        ownerEmail: ownerEmail || undefined,
        ownerPassword: ownerPassword || undefined,
      }),
    });
    const d = await res.json();
    setSaving(false);
    if (!res.ok) {
      toast({ title: 'Could not create institution', description: d.error, variant: 'error' });
      return;
    }
    toast({ title: 'Tenant institution provisioned', variant: 'success' });
    setOpen(false);
    setName('');
    setSlug('');
    setOwnerEmail('');
    setOwnerPassword('');
    load();
  };

  const toggleStatus = async (inst: InstRow) => {
    const next = inst.status === 'active' ? 'suspended' : 'active';
    const res = await fetch('/api/v1/institutions', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: inst.id, status: next }),
    });
    if (res.ok) {
      toast({ title: `Institution ${next}`, variant: 'success' });
      load();
    }
  };

  if (error) return <ErrorState description={error} onRetry={load} />;
  if (!list) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Institutions"
        description="Provision and manage strictly isolated institutional tenants."
        actions={
          <Button size="sm" onClick={() => setOpen(true)}>
            <Plus className="h-4 w-4" />
            Provision Institution
          </Button>
        }
      />

      <DataTable
        data={list}
        keyField={(i) => i.id}
        searchable
        searchPlaceholder="Search institutions..."
        searchFilter={(i, q) => i.name.toLowerCase().includes(q) || i.slug.toLowerCase().includes(q)}
        columns={[
          {
            key: 'name',
            header: 'Institution',
            render: (i) => (
              <div>
                <p className="font-medium text-[var(--acedra-text-primary)]">{i.name}</p>
                <p className="text-xs text-[var(--acedra-text-secondary)]">Slug: {i.slug}</p>
              </div>
            ),
          },
          { key: 'type', header: 'Type', render: (i) => <Badge variant="neutral">{i.institutionType}</Badge> },
          {
            key: 'status',
            header: 'Status',
            render: (i) => <Badge variant={i.status === 'active' ? 'success' : 'error'}>{i.status}</Badge>,
          },
          {
            key: 'actions',
            header: 'Actions',
            align: 'right',
            render: (i) => (
              <Button variant="outline" size="sm" onClick={() => toggleStatus(i)}>
                {i.status === 'active' ? 'Suspend' : 'Activate'}
              </Button>
            ),
          },
        ]}
      />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title="Provision New Institution" description="Creates an isolated tenant database scope, default roles, and owner account.">
          <form onSubmit={handleCreate} className="space-y-4">
            <FormField label="Institution name" required>
              <Input value={name} onChange={(e) => setName(e.target.value)} required />
            </FormField>
            <FormField label="Slug" required>
              <Input value={slug} onChange={(e) => setSlug(e.target.value)} placeholder="organization-slug" required />
            </FormField>
            <FormField label="Organization type">
              <Select
                value={instType}
                onChange={(e) => setInstType(e.target.value)}
                options={[
                  { value: 'organization', label: 'Educational / Independent Organization' },
                  { value: 'university', label: 'University' },
                  { value: 'college', label: 'College' },
                  { value: 'school', label: 'School (K-12)' },
                  { value: 'coaching_institute', label: 'Coaching Institute' },
                  { value: 'company', label: 'Corporate Training' },
                  { value: 'training_organization', label: 'Professional Training Provider' },
                ]}
              />
            </FormField>
            <FormField label="Owner email (optional)">
              <Input type="email" value={ownerEmail} onChange={(e) => setOwnerEmail(e.target.value)} />
            </FormField>
            <FormField label="Owner password (optional)">
              <Input type="password" minLength={8} value={ownerPassword} onChange={(e) => setOwnerPassword(e.target.value)} />
            </FormField>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={saving}>
                Provision Tenant
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
