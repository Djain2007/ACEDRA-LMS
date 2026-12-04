'use client';

import * as React from 'react';
import { useParams } from 'next/navigation';
import { Plus } from 'lucide-react';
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
  userId: string;
  displayName: string;
  email: string;
  status: string;
  progressPercent: number;
  enrolledAt: string;
}

export default function CourseParticipantsPage() {
  const { courseId } = useParams<{ courseId: string }>();
  const { toast } = useToast();
  const [list, setList] = React.useState<Participant[] | null>(null);
  const [directory, setDirectory] = React.useState<Array<{ id: string; displayName: string; email: string }>>([]);
  const [selectedUserId, setSelectedUserId] = React.useState('');
  const [open, setOpen] = React.useState(false);
  const [error, setError] = React.useState('');

  const load = React.useCallback(async () => {
    try {
      const [pRes, uRes] = await Promise.all([
        fetch(`/api/v1/courses/${courseId}/enrollments`),
        fetch('/api/v1/users').catch(() => null),
      ]);
      const pD = await pRes.json();
      if (!pRes.ok) {
        setError(pD.error ?? 'Failed to load participants');
        return;
      }
      setList(pD.participants ?? []);
      if (uRes && uRes.ok) {
        const uD = await uRes.json();
        const users = uD.users ?? [];
        setDirectory(users);
        if (users.length > 0 && !selectedUserId) setSelectedUserId(users[0].id);
      }
    } catch {
      setError('Failed to fetch participants');
    }
  }, [courseId, selectedUserId]);

  React.useEffect(() => {
    load();
  }, [load]);

  const enrollUser = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch(`/api/v1/courses/${courseId}/enrollments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: selectedUserId }),
    });
    if (res.ok) {
      toast({ title: 'Participant enrolled', variant: 'success' });
      setOpen(false);
      load();
    } else {
      const d = await res.json();
      toast({ title: 'Enrollment failed', description: d.error, variant: 'error' });
    }
  };

  const approveEnrollment = async (enrollmentId: string) => {
    const res = await fetch(`/api/v1/courses/${courseId}/enrollments`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enrollmentId, status: 'active' }),
    });
    if (res.ok) {
      toast({ title: 'Enrollment approved', variant: 'success' });
      load();
    }
  };

  if (error) return <ErrorState description={error} onRetry={load} />;
  if (!list) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Course Participants"
        description="Manage enrolled learners, approve pending requests, and track completion progress."
        actions={
          directory.length > 0 ? (
            <Button size="sm" onClick={() => setOpen(true)}>
              <Plus className="h-4 w-4" />
              Enroll Learner
            </Button>
          ) : null
        }
      />

      <DataTable
        data={list}
        keyField={(p) => p.id}
        searchable
        searchFilter={(p, q) => p.displayName.toLowerCase().includes(q) || p.email.toLowerCase().includes(q)}
        emptyTitle="No participants enrolled"
        emptyDescription="Enroll learners or enable open enrollment in course settings."
        columns={[
          {
            key: 'name',
            header: 'Participant',
            render: (p) => (
              <div>
                <p className="font-medium">{p.displayName}</p>
                <p className="text-xs text-[var(--acedra-text-secondary)]">{p.email}</p>
              </div>
            ),
          },
          {
            key: 'status',
            header: 'Status',
            render: (p) => (
              <Badge variant={p.status === 'active' || p.status === 'completed' ? 'success' : 'warning'}>
                {p.status}
              </Badge>
            ),
          },
          {
            key: 'progress',
            header: 'Progress',
            render: (p) => <ProgressBar value={p.progressPercent} showPercent className="w-36" />,
          },
          {
            key: 'actions',
            header: 'Actions',
            align: 'right',
            render: (p) =>
              p.status === 'pending' ? (
                <Button size="sm" variant="outline" onClick={() => approveEnrollment(p.id)}>
                  Approve
                </Button>
              ) : null,
          },
        ]}
      />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title="Enroll Participant">
          <form onSubmit={enrollUser} className="space-y-4">
            <FormField label="Select User">
              <Select
                value={selectedUserId}
                onChange={(e) => setSelectedUserId(e.target.value)}
                options={directory.map((u) => ({ value: u.id, label: `${u.displayName} (${u.email})` }))}
              />
            </FormField>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">Enroll</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
