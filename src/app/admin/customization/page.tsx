'use client';

import * as React from 'react';
import { Plus, RotateCcw } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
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

export default function AdminCustomizationPage() {
  const { toast } = useToast();
  const [scopeType, setScopeType] = React.useState<'institution' | 'org_unit' | 'course'>('institution');
  const [orgUnits, setOrgUnits] = React.useState<Array<{ id: string; code: string; name: string }>>([]);
  const [courses, setCourses] = React.useState<Array<{ id: string; code: string; title: string }>>([]);
  const [scopeId, setScopeId] = React.useState('self');
  const [settings, setSettings] = React.useState<SettingItem[] | null>(null);
  const [fields, setFields] = React.useState<Array<{ id: string; fieldKey: string; label: string; fieldType: string }>>([]);
  const [fieldOpen, setFieldOpen] = React.useState(false);
  const [fieldKey, setFieldKey] = React.useState('');
  const [fieldLabel, setFieldLabel] = React.useState('');
  const [error, setError] = React.useState('');

  React.useEffect(() => {
    Promise.all([
      fetch('/api/v1/org-units').then((r) => r.json()),
      fetch('/api/v1/courses?scope=all').then((r) => r.json()),
      fetch('/api/v1/customization/fields').then((r) => r.json()),
    ])
      .then(([uD, cD, fD]) => {
        setOrgUnits(uD.units ?? []);
        setCourses(cD.courses ?? []);
        setFields(fD.fields ?? []);
      })
      .catch(() => {});
  }, []);

  const loadSettings = React.useCallback(async () => {
    const qs = new URLSearchParams({ scopeType });
    if (scopeType === 'org_unit' && scopeId !== 'self') qs.set('orgUnitId', scopeId);
    if (scopeType === 'course' && scopeId !== 'self') qs.set('courseId', scopeId);
    const res = await fetch(`/api/v1/settings?${qs.toString()}`);
    const d = await res.json();
    if (!res.ok) setError(d.error ?? 'Failed to load settings');
    else setSettings(d.settings ?? []);
  }, [scopeType, scopeId]);

  React.useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const overrideSetting = async (key: string, value: unknown, resetToInherited = false) => {
    const res = await fetch('/api/v1/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key, scopeType, scopeId, value, resetToInherited }),
    });
    if (res.ok) {
      toast({ title: resetToInherited ? 'Reset to inherited value' : 'Override saved', variant: 'success' });
      loadSettings();
    } else {
      const d = await res.json();
      toast({ title: 'Override rejected', description: d.error, variant: 'error' });
    }
  };

  const createField = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/v1/customization/fields', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fieldKey, label: fieldLabel, fieldType: 'text' }),
    });
    if (res.ok) {
      toast({ title: 'Custom profile field added', variant: 'success' });
      setFieldOpen(false);
      setFieldKey('');
      setFieldLabel('');
      const fD = await fetch('/api/v1/customization/fields').then((r) => r.json());
      setFields(fD.fields ?? []);
    }
  };

  if (error) return <ErrorState description={error} />;
  if (!settings) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="No-Code Customization & Inheritance"
        description="Inspect and override settings across Institution, Organizational Unit, and Course scopes, plus custom user profile fields."
        actions={
          <Button size="sm" onClick={() => setFieldOpen(true)}>
            <Plus className="h-4 w-4" /> Custom Profile Field
          </Button>
        }
      />

      <Card>
        <CardHeader><CardTitle>Configuration Inheritance Explorer</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-4">
            <FormField label="Target Scope Level">
              <Select
                value={scopeType}
                onChange={(e) => {
                  const next = e.target.value as typeof scopeType;
                  setScopeType(next);
                  if (next === 'institution') setScopeId('self');
                  if (next === 'org_unit' && orgUnits[0]) setScopeId(orgUnits[0].id);
                  if (next === 'course' && courses[0]) setScopeId(courses[0].id);
                }}
                options={[
                  { value: 'institution', label: 'Institution' },
                  { value: 'org_unit', label: 'Organizational Unit' },
                  { value: 'course', label: 'Course' },
                ]}
              />
            </FormField>
            {scopeType === 'org_unit' && orgUnits.length > 0 ? (
              <FormField label="Organizational Unit">
                <Select
                  value={scopeId}
                  onChange={(e) => setScopeId(e.target.value)}
                  options={orgUnits.map((u) => ({ value: u.id, label: `${u.code} — ${u.name}` }))}
                />
              </FormField>
            ) : null}
            {scopeType === 'course' && courses.length > 0 ? (
              <FormField label="Course">
                <Select
                  value={scopeId}
                  onChange={(e) => setScopeId(e.target.value)}
                  options={courses.map((c) => ({ value: c.id, label: `${c.code} — ${c.title}` }))}
                />
              </FormField>
            ) : null}
          </div>

          <div className="divide-y divide-[var(--acedra-border)]">
            {settings
              .filter((s) => s.category === 'Terminology' || s.category === 'Attendance' || s.category === 'Grading')
              .map((s) => (
                <div key={s.key} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between text-xs">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold">{s.label}</span>
                      <Badge variant={s.isOverridden ? 'primary' : 'neutral'}>
                        {s.isOverridden ? `Overridden at ${scopeType}` : `Inherited from ${s.source}`}
                      </Badge>
                    </div>
                    <p className="text-[var(--acedra-text-secondary)]">{s.description}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Input
                      className="w-40"
                      type={s.valueType === 'number' ? 'number' : 'text'}
                      defaultValue={String(s.value)}
                      disabled={s.lockedByParent}
                      onBlur={(e) =>
                        overrideSetting(s.key, s.valueType === 'number' ? Number(e.target.value) : e.target.value)
                      }
                    />
                    {s.isOverridden ? (
                      <Button variant="ghost" size="icon" onClick={() => overrideSetting(s.key, null, true)}>
                        <RotateCcw className="h-3.5 w-3.5" />
                      </Button>
                    ) : null}
                  </div>
                </div>
              ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Custom User Profile Fields ({fields.length})</CardTitle></CardHeader>
        <CardContent className="text-xs">
          {fields.length === 0 ? (
            <p className="text-[var(--acedra-text-secondary)]">No custom profile fields defined yet (e.g., Member ID, Organization Code, Cohort).</p>
          ) : (
            <ul className="divide-y divide-[var(--acedra-border)]">
              {fields.map((f) => (
                <li key={f.id} className="flex justify-between py-2">
                  <span className="font-medium">{f.label}</span>
                  <code className="text-[var(--acedra-text-muted)]">{f.fieldKey} ({f.fieldType})</code>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Dialog open={fieldOpen} onOpenChange={setFieldOpen}>
        <DialogContent title="Add Custom Profile Field">
          <form onSubmit={createField} className="space-y-4">
            <FormField label="Field label" required>
              <Input value={fieldLabel} onChange={(e) => setFieldLabel(e.target.value)} placeholder="Employee ID" required />
            </FormField>
            <FormField label="Field key" required>
              <Input value={fieldKey} onChange={(e) => setFieldKey(e.target.value)} placeholder="employee_id" required />
            </FormField>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setFieldOpen(false)}>Cancel</Button>
              <Button type="submit">Add Field</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
