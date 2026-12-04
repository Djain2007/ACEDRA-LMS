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
  Textarea,
} from '@/components/ui';
import { useToast } from '@/components/providers/ToastProvider';

interface AssignmentRow {
  id: string;
  title: string;
  maxMarks: string;
  dueAt: string | null;
  course: { title: string; code: string } | null;
}

export default function TeachAssignmentsPage() {
  const { toast } = useToast();
  const [assignments, setAssignments] = React.useState<AssignmentRow[] | null>(null);
  const [courses, setCourses] = React.useState<Array<{ id: string; code: string; title: string }>>([]);
  const [open, setOpen] = React.useState(false);
  const [courseId, setCourseId] = React.useState('');
  const [title, setTitle] = React.useState('');
  const [instructions, setInstructions] = React.useState('');
  const [maxMarks, setMaxMarks] = React.useState('100');
  const [dueAt, setDueAt] = React.useState('');
  const [error, setError] = React.useState('');

  const load = React.useCallback(async () => {
    try {
      const [aRes, cRes] = await Promise.all([
        fetch('/api/v1/assignments'),
        fetch('/api/v1/courses?scope=teaching'),
      ]);
      const [aD, cD] = await Promise.all([aRes.json(), cRes.json()]);
      if (!aRes.ok) setError(aD.error ?? 'Failed to load assignments');
      else {
        setAssignments(aD.assignments ?? []);
        const cs = cD.courses ?? [];
        setCourses(cs);
        if (cs.length > 0 && !courseId) setCourseId(cs[0].id);
      }
    } catch {
      setError('Failed to fetch assignments');
    }
  }, [courseId]);

  React.useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/v1/assignments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        courseId,
        title,
        instructions,
        maxMarks: Number(maxMarks) || 100,
        dueAt: dueAt ? new Date(dueAt).toISOString() : null,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      toast({ title: 'Could not create assignment', description: d.error, variant: 'error' });
      return;
    }
    toast({ title: 'Assignment created', variant: 'success' });
    setOpen(false);
    setTitle('');
    setInstructions('');
    load();
  };

  if (error) return <ErrorState description={error} onRetry={load} />;
  if (!assignments) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Assignments"
        description="Create coursework assignments with deadlines, late policies, and linked gradebook columns."
        actions={
          <Button size="sm" onClick={() => setOpen(true)} disabled={courses.length === 0}>
            <Plus className="h-4 w-4" /> New Assignment
          </Button>
        }
      />

      <DataTable
        data={assignments}
        keyField={(a) => a.id}
        searchable
        searchFilter={(a, q) => a.title.toLowerCase().includes(q)}
        emptyTitle="No assignments created"
        emptyDescription="Create an assignment to collect student submissions."
        columns={[
          { key: 'title', header: 'Assignment', render: (a) => <span className="font-medium">{a.title}</span> },
          { key: 'course', header: 'Course', render: (a) => a.course ? `${a.course.code} — ${a.course.title}` : '—' },
          { key: 'marks', header: 'Max Marks', render: (a) => <Badge variant="neutral">{a.maxMarks}</Badge> },
          { key: 'due', header: 'Due Date', render: (a) => (a.dueAt ? new Date(a.dueAt).toLocaleDateString() : 'No deadline') },
        ]}
      />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title="Create Assignment">
          <form onSubmit={handleCreate} className="space-y-4">
            <FormField label="Course">
              <Select
                value={courseId}
                onChange={(e) => setCourseId(e.target.value)}
                options={courses.map((c) => ({ value: c.id, label: `${c.code} — ${c.title}` }))}
              />
            </FormField>
            <FormField label="Assignment title" required>
              <Input value={title} onChange={(e) => setTitle(e.target.value)} required />
            </FormField>
            <FormField label="Instructions">
              <Textarea rows={4} value={instructions} onChange={(e) => setInstructions(e.target.value)} />
            </FormField>
            <div className="grid grid-cols-2 gap-3">
              <FormField label="Max marks">
                <Input type="number" value={maxMarks} onChange={(e) => setMaxMarks(e.target.value)} />
              </FormField>
              <FormField label="Due date">
                <Input type="datetime-local" value={dueAt} onChange={(e) => setDueAt(e.target.value)} />
              </FormField>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit">Create Assignment</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
