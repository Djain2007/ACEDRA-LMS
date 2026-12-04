'use client';

import * as React from 'react';
import {
  Badge,
  Button,
  DataTable,
  Dialog,
  DialogContent,
  ErrorState,
  FormField,
  PageHeader,
  PageSkeleton,
  ProgressBar,
  Select,
} from '@/components/ui';
import { useToast } from '@/components/providers/ToastProvider';

interface Participant {
  id: string;
  displayName: string;
  email: string;
  status: string;
  progressPercent: number;
}

export default function AdminEnrollmentsPage() {
  const { toast } = useToast();
  const [courses, setCourses] = React.useState<Array<{ id: string; code: string; title: string }>>([]);
  const [courseId, setCourseId] = React.useState('');
  const [participants, setParticipants] = React.useState<Participant[] | null>(null);
  const [users, setUsers] = React.useState<Array<{ id: string; displayName: string; email: string }>>([]);
  const [selectedUserId, setSelectedUserId] = React.useState('');
  const [open, setOpen] = React.useState(false);
  const [error, setError] = React.useState('');

  React.useEffect(() => {
    Promise.all([fetch('/api/v1/courses?scope=all').then((r) => r.json()), fetch('/api/v1/users').then((r) => r.json())])
      .then(([cD, uD]) => {
        const cs = cD.courses ?? [];
        const us = uD.users ?? [];
        setCourses(cs);
        setUsers(us);
        if (cs.length > 0) setCourseId(cs[0].id);
        if (us.length > 0) setSelectedUserId(us[0].id);
      })
      .catch(() => setError('Failed to load enrollment data'));
  }, []);

  const loadRoster = React.useCallback(async () => {
    if (!courseId) {
      setParticipants([]);
      return;
    }
    const res = await fetch(`/api/v1/courses/${courseId}/enrollments`);
    const d = await res.json();
    if (res.ok) setParticipants(d.participants ?? []);
  }, [courseId]);

  React.useEffect(() => {
    loadRoster();
  }, [loadRoster]);

  const enroll = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch(`/api/v1/courses/${courseId}/enrollments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: selectedUserId }),
    });
    if (res.ok) {
      toast({ title: 'User enrolled in course', variant: 'success' });
      setOpen(false);
      loadRoster();
    }
  };

  if (error) return <ErrorState description={error} />;
  if (participants === null) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Enrollments"
        description="Manage course rosters, manual enrollments, and pending enrollment approvals."
        actions={
          <Button size="sm" onClick={() => setOpen(true)} disabled={!courseId || users.length === 0}>
            Enroll User
          </Button>
        }
      />

      {courses.length > 0 ? (
        <div className="max-w-sm">
          <FormField label="Course">
            <Select
              value={courseId}
              onChange={(e) => setCourseId(e.target.value)}
              options={courses.map((c) => ({ value: c.id, label: `${c.code} — ${c.title}` }))}
            />
          </FormField>
        </div>
      ) : null}

      <DataTable
        data={participants}
        keyField={(p) => p.id}
        searchable
        searchFilter={(p, q) => p.displayName.toLowerCase().includes(q) || p.email.toLowerCase().includes(q)}
        columns={[
          { key: 'name', header: 'Learner', render: (p) => `${p.displayName} (${p.email})` },
          {
            key: 'status',
            header: 'Status',
            render: (p) => <Badge variant={p.status === 'active' || p.status === 'completed' ? 'success' : 'warning'}>{p.status}</Badge>,
          },
          { key: 'progress', header: 'Progress', render: (p) => <ProgressBar value={p.progressPercent} showPercent className="w-36" /> },
        ]}
      />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title="Enroll User">
          <form onSubmit={enroll} className="space-y-4">
            <FormField label="User">
              <Select
                value={selectedUserId}
                onChange={(e) => setSelectedUserId(e.target.value)}
                options={users.map((u) => ({ value: u.id, label: `${u.displayName} (${u.email})` }))}
              />
            </FormField>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit">Enroll</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
