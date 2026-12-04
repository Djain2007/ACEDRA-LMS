'use client';

import * as React from 'react';
import { Network, Plus } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Dialog,
  DialogContent,
  EmptyState,
  ErrorState,
  FormField,
  Input,
  PageHeader,
  PageSkeleton,
  Select,
} from '@/components/ui';
import { useToast } from '@/components/providers/ToastProvider';

interface OrgLevel {
  id: string;
  key: string;
  singularLabel: string;
  pluralLabel: string;
  depthOrder: number;
  canHoldCourses: boolean;
}

interface OrgUnit {
  id: string;
  levelId: string;
  parentId: string | null;
  code: string;
  name: string;
  visibility: string;
}

export default function AdminStructurePage() {
  const { toast } = useToast();
  const [levels, setLevels] = React.useState<OrgLevel[] | null>(null);
  const [units, setUnits] = React.useState<OrgUnit[]>([]);
  const [error, setError] = React.useState('');

  const [levelOpen, setLevelOpen] = React.useState(false);
  const [lvlKey, setLvlKey] = React.useState('');
  const [lvlSingular, setLvlSingular] = React.useState('');
  const [lvlPlural, setLvlPlural] = React.useState('');

  const [unitOpen, setUnitOpen] = React.useState(false);
  const [unitLevelId, setUnitLevelId] = React.useState('');
  const [unitParentId, setUnitParentId] = React.useState('');
  const [unitCode, setUnitCode] = React.useState('');
  const [unitName, setUnitName] = React.useState('');
  const [unitVisibility, setUnitVisibility] = React.useState<'public' | 'internal' | 'private'>('internal');
  const [saving, setSaving] = React.useState(false);

  const load = React.useCallback(async () => {
    setError('');
    try {
      const res = await fetch('/api/v1/org-units');
      const d = await res.json();
      if (!res.ok) {
        setError(d.error ?? 'Failed to load organizational structure');
        return;
      }
      const lvls = (d.levels ?? []) as OrgLevel[];
      setLevels(lvls);
      setUnits(d.units ?? []);
      if (lvls.length > 0 && !unitLevelId) setUnitLevelId(lvls[0]!.id);
    } catch {
      setError('Failed to fetch structure');
    }
  }, [unitLevelId]);

  React.useEffect(() => {
    load();
  }, [load]);

  const handleAddLevel = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const res = await fetch('/api/v1/org-levels', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        key: lvlKey,
        singularLabel: lvlSingular,
        pluralLabel: lvlPlural,
        depthOrder: (levels?.length ?? 0) + 1,
        canHoldCourses: true,
      }),
    });
    const d = await res.json();
    setSaving(false);
    if (!res.ok) {
      toast({ title: 'Failed to add level', description: d.error, variant: 'error' });
      return;
    }
    toast({ title: 'Hierarchy level added', variant: 'success' });
    setLevelOpen(false);
    setLvlKey('');
    setLvlSingular('');
    setLvlPlural('');
    load();
  };

  const handleAddUnit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const res = await fetch('/api/v1/org-units', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        levelId: unitLevelId,
        parentId: unitParentId || null,
        code: unitCode,
        name: unitName,
        visibility: unitVisibility,
      }),
    });
    const d = await res.json();
    setSaving(false);
    if (!res.ok) {
      toast({ title: 'Failed to create unit', description: d.error, variant: 'error' });
      return;
    }
    toast({ title: 'Organizational unit created', variant: 'success' });
    setUnitOpen(false);
    setUnitCode('');
    setUnitName('');
    load();
  };

  if (error) return <ErrorState description={error} onRetry={load} />;
  if (!levels) return <PageSkeleton />;

  const levelMap = new Map(levels.map((l) => [l.id, l]));

  const renderTree = (parentId: string | null = null, depth = 0): React.ReactNode => {
    const children = units.filter((u) => u.parentId === parentId);
    if (children.length === 0) return null;
    return (
      <ul className={depth > 0 ? 'ml-6 border-l border-[var(--acedra-border)] pl-4 space-y-2 mt-2' : 'space-y-2'}>
        {children.map((u) => {
          const lvl = levelMap.get(u.levelId);
          return (
            <li key={u.id}>
              <div className="flex items-center justify-between rounded-[var(--acedra-radius-sm)] border border-[var(--acedra-border)] bg-[var(--acedra-surface)] px-3.5 py-2.5">
                <div className="flex items-center gap-2.5">
                  <Network className="h-4 w-4 text-[var(--acedra-primary-interactive)]" />
                  <div>
                    <p className="text-xs font-semibold text-[var(--acedra-text-primary)]">{u.name}</p>
                    <p className="text-[11px] text-[var(--acedra-text-secondary)]">
                      {lvl?.singularLabel ?? 'Unit'} · Code: {u.code}
                    </p>
                  </div>
                </div>
                <Badge variant="neutral">{u.visibility}</Badge>
              </div>
              {renderTree(u.id, depth + 1)}
            </li>
          );
        })}
      </ul>
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Organizational Structure Builder"
        description="Define custom hierarchy levels and build nested campuses, faculties, divisions, departments, or batches."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => setLevelOpen(true)}>
              <Plus className="h-4 w-4" />
              Add Hierarchy Level
            </Button>
            <Button size="sm" onClick={() => setUnitOpen(true)} disabled={levels.length === 0}>
              <Plus className="h-4 w-4" />
              Create Unit
            </Button>
          </>
        }
      />

      <Card>
        <CardHeader>
          <CardTitle>Configured Hierarchy Levels</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap items-center gap-2">
            {levels.map((lvl, idx) => (
              <React.Fragment key={lvl.id}>
                {idx > 0 ? <span className="text-xs text-[var(--acedra-text-muted)]">→</span> : null}
                <Badge variant="primary">
                  {lvl.depthOrder}. {lvl.singularLabel} ({lvl.pluralLabel})
                </Badge>
              </React.Fragment>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Organizational Tree ({units.length} units)</CardTitle>
        </CardHeader>
        <CardContent>
          {units.length === 0 ? (
            <EmptyState
              title="No organizational units created"
              description="Create your first top-level organizational unit to organize courses and administrators."
              action={
                <Button size="sm" onClick={() => setUnitOpen(true)}>
                  Create First Unit
                </Button>
              }
            />
          ) : (
            renderTree(null, 0)
          )}
        </CardContent>
      </Card>

      <Dialog open={levelOpen} onOpenChange={setLevelOpen}>
        <DialogContent title="Add Hierarchy Level" description="Examples: Campus, Faculty, Division, Department, Center.">
          <form onSubmit={handleAddLevel} className="space-y-4">
            <FormField label="Level key" required hint="Lowercase identifier, e.g. division">
              <Input value={lvlKey} onChange={(e) => setLvlKey(e.target.value)} required />
            </FormField>
            <FormField label="Singular label" required>
              <Input value={lvlSingular} onChange={(e) => setLvlSingular(e.target.value)} required />
            </FormField>
            <FormField label="Plural label" required>
              <Input value={lvlPlural} onChange={(e) => setLvlPlural(e.target.value)} required />
            </FormField>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setLevelOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={saving}>
                Add Level
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={unitOpen} onOpenChange={setUnitOpen}>
        <DialogContent title="Create Organizational Unit">
          <form onSubmit={handleAddUnit} className="space-y-4">
            <FormField label="Hierarchy level" required>
              <Select
                value={unitLevelId}
                onChange={(e) => setUnitLevelId(e.target.value)}
                options={levels.map((l) => ({ value: l.id, label: `${l.depthOrder}. ${l.singularLabel}` }))}
              />
            </FormField>
            <FormField label="Parent unit">
              <Select
                value={unitParentId}
                onChange={(e) => setUnitParentId(e.target.value)}
                options={[
                  { value: '', label: 'Top-level (no parent)' },
                  ...units.map((u) => ({ value: u.id, label: `${u.name} (${u.code})` })),
                ]}
              />
            </FormField>
            <FormField label="Unit code" required>
              <Input value={unitCode} onChange={(e) => setUnitCode(e.target.value)} placeholder="CS-DEPT" required />
            </FormField>
            <FormField label="Unit name" required>
              <Input value={unitName} onChange={(e) => setUnitName(e.target.value)} placeholder="Computer Science" required />
            </FormField>
            <FormField label="Visibility">
              <Select
                value={unitVisibility}
                onChange={(e) => setUnitVisibility(e.target.value as 'public' | 'internal' | 'private')}
                options={[
                  { value: 'internal', label: 'Internal (institution)' },
                  { value: 'public', label: 'Public' },
                  { value: 'private', label: 'Private' },
                ]}
              />
            </FormField>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setUnitOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={saving}>
                Create Unit
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
