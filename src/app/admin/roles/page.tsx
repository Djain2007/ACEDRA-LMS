'use client';

import * as React from 'react';
import { Copy, Plus, Shield } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Checkbox,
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

interface RoleDto {
  id: string;
  key: string;
  name: string;
  description: string | null;
  tier: string;
  scopeLevel: string;
  inheritsFromId: string | null;
  isSystemDefault: boolean;
  permissions: string[];
}

interface PermDef {
  key: string;
  domain: string;
  label: string;
}

export default function AdminRolesPage() {
  const { toast } = useToast();
  const [roles, setRoles] = React.useState<RoleDto[] | null>(null);
  const [catalog, setCatalog] = React.useState<PermDef[]>([]);
  const [selectedRoleId, setSelectedRoleId] = React.useState<string>('');
  const [error, setError] = React.useState('');

  const [createOpen, setCreateOpen] = React.useState(false);
  const [newKey, setNewKey] = React.useState('');
  const [newName, setNewName] = React.useState('');
  const [newTier, setNewTier] = React.useState<'institution' | 'teaching' | 'learning'>('institution');
  const [duplicateFrom, setDuplicateFrom] = React.useState('');
  const [saving, setSaving] = React.useState(false);

  const load = React.useCallback(async () => {
    setError('');
    try {
      const res = await fetch('/api/v1/roles');
      const d = await res.json();
      if (!res.ok) {
        setError(d.error ?? 'Failed to load roles');
        return;
      }
      const list = (d.roles ?? []) as RoleDto[];
      setRoles(list);
      setCatalog(d.permissionCatalog ?? []);
      if (list.length > 0 && !selectedRoleId) {
        setSelectedRoleId(list[0]!.id);
      }
    } catch {
      setError('Failed to fetch roles');
    }
  }, [selectedRoleId]);

  React.useEffect(() => {
    load();
  }, [load]);

  const activeRole = roles?.find((r) => r.id === selectedRoleId) ?? null;

  const groupedPerms = React.useMemo(() => {
    const map = new Map<string, PermDef[]>();
    for (const p of catalog) {
      const arr = map.get(p.domain) ?? [];
      arr.push(p);
      map.set(p.domain, arr);
    }
    return Array.from(map.entries());
  }, [catalog]);

  const togglePermission = (permKey: string) => {
    if (!activeRole || !roles) return;
    const has = activeRole.permissions.includes(permKey);
    const nextPerms = has
      ? activeRole.permissions.filter((p) => p !== permKey)
      : [...activeRole.permissions, permKey];
    setRoles(roles.map((r) => (r.id === activeRole.id ? { ...r, permissions: nextPerms } : r)));
  };

  const saveRole = async () => {
    if (!activeRole) return;
    setSaving(true);
    const res = await fetch(`/api/v1/roles/${activeRole.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: activeRole.name,
        inheritsFromId: activeRole.inheritsFromId,
        permissions: activeRole.permissions,
      }),
    });
    setSaving(false);
    if (res.ok) {
      toast({ title: 'Role permissions updated', variant: 'success' });
      load();
    } else {
      const d = await res.json();
      toast({ title: 'Update failed', description: d.error, variant: 'error' });
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const res = await fetch('/api/v1/roles', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        key: newKey,
        name: newName,
        tier: newTier,
        duplicateFromRoleId: duplicateFrom || undefined,
      }),
    });
    const d = await res.json();
    setSaving(false);
    if (!res.ok) {
      toast({ title: 'Could not create role', description: d.error, variant: 'error' });
      return;
    }
    toast({ title: 'Role created', variant: 'success' });
    setCreateOpen(false);
    setNewKey('');
    setNewName('');
    setDuplicateFrom('');
    await load();
    if (d.role?.id) setSelectedRoleId(d.role.id);
  };

  if (error) return <ErrorState description={error} onRetry={load} />;
  if (!roles) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Roles & Permissions"
        description="Customize role templates, build custom roles, configure inheritance, and control granular permissions."
        actions={
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            Create Role
          </Button>
        }
      />

      <div className="grid gap-5 lg:grid-cols-[280px_1fr]">
        <Card className="h-fit">
          <CardHeader>
            <CardTitle>Institutional Roles ({roles.length})</CardTitle>
          </CardHeader>
          <CardContent className="p-2 space-y-0.5 max-h-[600px] overflow-y-auto">
            {roles.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setSelectedRoleId(r.id)}
                className={`w-full text-left rounded-[var(--acedra-radius-sm)] px-3 py-2 text-xs transition-colors cursor-pointer ${
                  r.id === selectedRoleId
                    ? 'bg-[var(--acedra-primary-interactive)]/10 text-[var(--acedra-primary-interactive)] font-medium'
                    : 'hover:bg-[var(--acedra-surface-subtle)] text-[var(--acedra-text-primary)]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate">{r.name}</span>
                  <Badge variant="neutral">{r.tier}</Badge>
                </div>
              </button>
            ))}
          </CardContent>
        </Card>

        {activeRole ? (
          <Card>
            <CardHeader>
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Shield className="h-4 w-4 text-[var(--acedra-primary-interactive)]" />
                  {activeRole.name}
                </CardTitle>
                <p className="mt-0.5 text-xs text-[var(--acedra-text-secondary)]">
                  Key: <code>{activeRole.key}</code> · Scope: {activeRole.scopeLevel}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setDuplicateFrom(activeRole.id);
                    setNewKey(`${activeRole.key}_copy`);
                    setNewName(`${activeRole.name} (Copy)`);
                    setCreateOpen(true);
                  }}
                >
                  <Copy className="h-3.5 w-3.5" />
                  Duplicate
                </Button>
                <Button size="sm" loading={saving} onClick={saveRole}>
                  Save Permissions
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="max-w-sm">
                <FormField label="Inherits permissions from">
                  <Select
                    value={activeRole.inheritsFromId ?? ''}
                    onChange={(e) => {
                      const val = e.target.value || null;
                      setRoles(roles.map((r) => (r.id === activeRole.id ? { ...r, inheritsFromId: val } : r)));
                    }}
                    options={[
                      { value: '', label: 'No parent role (standalone)' },
                      ...roles
                        .filter((r) => r.id !== activeRole.id)
                        .map((r) => ({ value: r.id, label: r.name })),
                    ]}
                  />
                </FormField>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                {groupedPerms.map(([domain, perms]) => (
                  <div
                    key={domain}
                    className="rounded-[var(--acedra-radius-md)] border border-[var(--acedra-border)] p-3.5 space-y-2.5"
                  >
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--acedra-text-secondary)]">
                      {domain}
                    </h3>
                    <div className="space-y-2">
                      {perms.map((p) => {
                        const checked = activeRole.permissions.includes(p.key);
                        return (
                          <label key={p.key} className="flex items-start gap-2.5 cursor-pointer text-xs">
                            <Checkbox checked={checked} onCheckedChange={() => togglePermission(p.key)} />
                            <div>
                              <p className="font-medium text-[var(--acedra-text-primary)]">{p.label}</p>
                              <p className="text-[11px] text-[var(--acedra-text-muted)]">{p.key}</p>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        ) : null}
      </div>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent title="Create Custom Role" description="Define a new institutional, teaching, or learning role.">
          <form onSubmit={handleCreate} className="space-y-4">
            <FormField label="Role display name" required>
              <Input value={newName} onChange={(e) => setNewName(e.target.value)} required />
            </FormField>
            <FormField label="Role key" required hint="Lowercase letters, numbers, underscores">
              <Input value={newKey} onChange={(e) => setNewKey(e.target.value)} required />
            </FormField>
            <FormField label="Role tier">
              <Select
                value={newTier}
                onChange={(e) => setNewTier(e.target.value as 'institution' | 'teaching' | 'learning')}
                options={[
                  { value: 'institution', label: 'Institution' },
                  { value: 'teaching', label: 'Teaching' },
                  { value: 'learning', label: 'Learning' },
                ]}
              />
            </FormField>
            <FormField label="Duplicate permissions from">
              <Select
                value={duplicateFrom}
                onChange={(e) => setDuplicateFrom(e.target.value)}
                options={[
                  { value: '', label: 'Start empty' },
                  ...roles.map((r) => ({ value: r.id, label: r.name })),
                ]}
              />
            </FormField>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={saving}>
                Create Role
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
