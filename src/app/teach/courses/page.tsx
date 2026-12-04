'use client';

import * as React from 'react';
import Link from 'next/link';
import { Plus } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  Checkbox,
  Dialog,
  DialogContent,
  EmptyState,
  ErrorState,
  FormField,
  Input,
  PageHeader,
  PageSkeleton,
  Select,
  Textarea,
} from '@/components/ui';
import { useToast } from '@/components/providers/ToastProvider';

interface CourseRow {
  id: string;
  code: string;
  title: string;
  shortDescription: string | null;
  status: string;
  difficulty: string;
  deliveryMode: string;
  isTemplate: boolean;
}

export default function TeachCoursesPage() {
  const { toast } = useToast();
  const [courses, setCourses] = React.useState<CourseRow[] | null>(null);
  const [templates, setTemplates] = React.useState<CourseRow[]>([]);
  const [error, setError] = React.useState('');
  const [open, setOpen] = React.useState(false);

  const [code, setCode] = React.useState('');
  const [title, setTitle] = React.useState('');
  const [shortDesc, setShortDesc] = React.useState('');
  const [deliveryMode, setDeliveryMode] = React.useState<'self_paced' | 'instructor_led' | 'blended' | 'scheduled' | 'cohort'>('instructor_led');
  const [enrollmentMethod, setEnrollmentMethod] = React.useState<'open' | 'manual' | 'approval' | 'code'>('open');
  const [visibility, setVisibility] = React.useState<'public' | 'institution' | 'private'>('institution');
  const [certEligible, setCertEligible] = React.useState(true);
  const [isTemplate, setIsTemplate] = React.useState(false);
  const [cloneFromId, setCloneFromId] = React.useState('');
  const [saving, setSaving] = React.useState(false);

  const load = React.useCallback(async () => {
    try {
      const [cRes, tRes] = await Promise.all([
        fetch('/api/v1/courses?scope=teaching'),
        fetch('/api/v1/courses?scope=templates'),
      ]);
      const [cD, tD] = await Promise.all([cRes.json(), tRes.json()]);
      if (!cRes.ok) setError(cD.error ?? 'Failed to load courses');
      else {
        setCourses(cD.courses ?? []);
        setTemplates(tD.courses ?? []);
      }
    } catch {
      setError('Failed to fetch courses');
    }
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const res = await fetch('/api/v1/courses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code,
        title,
        shortDescription: shortDesc || undefined,
        deliveryMode,
        enrollmentMethod,
        visibility,
        certificateEligible: certEligible,
        isTemplate,
        cloneFromCourseId: cloneFromId || undefined,
      }),
    });
    const d = await res.json();
    setSaving(false);
    if (!res.ok) {
      toast({ title: 'Could not create course', description: d.error, variant: 'error' });
      return;
    }
    toast({ title: 'Course created', variant: 'success' });
    setOpen(false);
    setCode('');
    setTitle('');
    setShortDesc('');
    setCloneFromId('');
    load();
  };

  if (error) return <ErrorState description={error} onRetry={load} />;
  if (!courses) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Courses"
        description="Create courses from scratch or institutional templates and open the Course Authoring Studio."
        actions={
          <Button size="sm" onClick={() => setOpen(true)}>
            <Plus className="h-4 w-4" />
            New Course
          </Button>
        }
      />

      {courses.length === 0 ? (
        <EmptyState
          title="No courses created yet"
          description="Create your first course to author modules, lessons, and assessments."
          action={<Button size="sm" onClick={() => setOpen(true)}>Create Course</Button>}
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {courses.map((c) => (
            <Card key={c.id}>
              <CardContent className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[var(--acedra-text-secondary)]">{c.code}</span>
                  <div className="flex gap-1">
                    {c.isTemplate ? <Badge variant="info">Template</Badge> : null}
                    <Badge variant={c.status === 'published' ? 'success' : 'warning'}>{c.status}</Badge>
                  </div>
                </div>
                <h2 className="text-sm font-semibold text-[var(--acedra-text-primary)]">{c.title}</h2>
                <p className="text-xs text-[var(--acedra-text-secondary)] line-clamp-2">
                  {c.shortDescription ?? 'No description added yet.'}
                </p>
                <div className="flex gap-2 pt-1">
                  <Link
                    href={`/teach/courses/${c.id}/builder`}
                    className="inline-flex h-8 flex-1 items-center justify-center rounded-[var(--acedra-radius-sm)] bg-[var(--acedra-primary-interactive)] text-xs font-medium text-[var(--acedra-primary-foreground)] hover:bg-[var(--acedra-primary-hover)]"
                  >
                    Open Studio
                  </Link>
                  <Link
                    href={`/teach/courses/${c.id}/participants`}
                    className="inline-flex h-8 items-center justify-center rounded-[var(--acedra-radius-sm)] border border-[var(--acedra-border)] px-3 text-xs font-medium hover:bg-[var(--acedra-surface-subtle)]"
                  >
                    Roster
                  </Link>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title="Create New Course" description="Configure delivery mode, visibility, and optional course template.">
          <form onSubmit={handleCreate} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="Course code" required>
                <Input value={code} onChange={(e) => setCode(e.target.value)} placeholder="CS-101" required />
              </FormField>
              <FormField label="Clone from template">
                <Select
                  value={cloneFromId}
                  onChange={(e) => setCloneFromId(e.target.value)}
                  options={[
                    { value: '', label: 'Blank course' },
                    ...templates.map((t) => ({ value: t.id, label: `${t.code} — ${t.title}` })),
                  ]}
                />
              </FormField>
            </div>
            <FormField label="Course title" required>
              <Input value={title} onChange={(e) => setTitle(e.target.value)} required />
            </FormField>
            <FormField label="Short description">
              <Textarea rows={2} value={shortDesc} onChange={(e) => setShortDesc(e.target.value)} />
            </FormField>
            <div className="grid gap-3 sm:grid-cols-3">
              <FormField label="Delivery mode">
                <Select
                  value={deliveryMode}
                  onChange={(e) => setDeliveryMode(e.target.value as typeof deliveryMode)}
                  options={[
                    { value: 'instructor_led', label: 'Instructor-led' },
                    { value: 'self_paced', label: 'Self-paced' },
                    { value: 'blended', label: 'Blended' },
                    { value: 'scheduled', label: 'Scheduled' },
                    { value: 'cohort', label: 'Cohort-based' },
                  ]}
                />
              </FormField>
              <FormField label="Enrollment">
                <Select
                  value={enrollmentMethod}
                  onChange={(e) => setEnrollmentMethod(e.target.value as typeof enrollmentMethod)}
                  options={[
                    { value: 'open', label: 'Open' },
                    { value: 'manual', label: 'Manual' },
                    { value: 'approval', label: 'Approval' },
                    { value: 'code', label: 'Join Code' },
                  ]}
                />
              </FormField>
              <FormField label="Visibility">
                <Select
                  value={visibility}
                  onChange={(e) => setVisibility(e.target.value as typeof visibility)}
                  options={[
                    { value: 'institution', label: 'Institution' },
                    { value: 'public', label: 'Public Catalog' },
                    { value: 'private', label: 'Private' },
                  ]}
                />
              </FormField>
            </div>
            <div className="flex flex-wrap gap-5 pt-1 text-xs">
              <label className="flex items-center gap-2 cursor-pointer">
                <Checkbox checked={certEligible} onCheckedChange={(c) => setCertEligible(Boolean(c))} />
                Certificate eligible upon completion
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <Checkbox checked={isTemplate} onCheckedChange={(c) => setIsTemplate(Boolean(c))} />
                Save as reusable template
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={saving}>
                Create Course
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
