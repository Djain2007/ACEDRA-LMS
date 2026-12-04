'use client';

import * as React from 'react';
import { Plus, QrCode } from 'lucide-react';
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

interface SessionRow {
  id: string;
  courseId: string;
  title: string;
  sessionDate: string;
  qrToken: string | null;
  course: { code: string; title: string } | null;
  records: Array<{ userId: string; userName: string; status: string; method: string }>;
}

export default function TeachAttendancePage() {
  const { toast } = useToast();
  const [sessions, setSessions] = React.useState<SessionRow[] | null>(null);
  const [qrEnabled, setQrEnabled] = React.useState(true);
  const [courses, setCourses] = React.useState<Array<{ id: string; code: string; title: string }>>([]);
  const [open, setOpen] = React.useState(false);
  const [courseId, setCourseId] = React.useState('');
  const [title, setTitle] = React.useState('');
  const [enableQr, setEnableQr] = React.useState(true);
  const [error, setError] = React.useState('');

  const [markOpen, setMarkOpen] = React.useState<SessionRow | null>(null);
  const [roster, setRoster] = React.useState<Array<{ userId: string; displayName: string; email: string }>>([]);

  const load = React.useCallback(async () => {
    try {
      const [attRes, cRes] = await Promise.all([
        fetch('/api/v1/attendance'),
        fetch('/api/v1/courses?scope=all'),
      ]);
      const [attD, cD] = await Promise.all([attRes.json(), cRes.json()]);
      setSessions(attD.sessions ?? []);
      setQrEnabled(Boolean(attD.qrModuleEnabled));
      const cs = cD.courses ?? [];
      setCourses(cs);
      if (cs.length > 0 && !courseId) setCourseId(cs[0].id);
    } catch {
      setError('Failed to load attendance sessions');
    }
  }, [courseId]);

  React.useEffect(() => {
    load();
  }, [load]);

  const createSession = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/v1/attendance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'create_session', courseId, title, enableQr: qrEnabled && enableQr }),
    });
    if (res.ok) {
      toast({ title: 'Attendance session created', variant: 'success' });
      setOpen(false);
      setTitle('');
      load();
    }
  };

  const openRegister = async (sess: SessionRow) => {
    setMarkOpen(sess);
    const res = await fetch(`/api/v1/courses/${sess.courseId}/enrollments`);
    const d = await res.json();
    setRoster(d.participants ?? []);
  };

  const markUser = async (sessionId: string, userId: string, status: 'present' | 'absent' | 'late' | 'excused') => {
    const res = await fetch('/api/v1/attendance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'mark', sessionId, userId, status }),
    });
    if (res.ok) {
      toast({ title: `Marked ${status}`, variant: 'success' });
      load();
    }
  };

  if (error) return <ErrorState description={error} onRetry={load} />;
  if (!sessions) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Attendance Register"
        description="Manage manual attendance sheets and optional QR check-in codes."
        actions={
          <Button size="sm" onClick={() => setOpen(true)} disabled={courses.length === 0}>
            <Plus className="h-4 w-4" /> New Session
          </Button>
        }
      />

      <div className="space-y-4">
        {sessions.map((s) => (
          <Card key={s.id}>
            <CardHeader>
              <div>
                <CardTitle>{s.title}</CardTitle>
                <p className="text-xs text-[var(--acedra-text-secondary)]">
                  {s.course?.code} · {new Date(s.sessionDate).toLocaleString()}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {s.qrToken && qrEnabled ? (
                  <Badge variant="info">
                    <QrCode className="h-3 w-3" /> QR Code: {s.qrToken}
                  </Badge>
                ) : null}
                <Button size="sm" variant="outline" onClick={() => openRegister(s)}>
                  Mark Register ({s.records.length})
                </Button>
              </div>
            </CardHeader>
            <CardContent className="text-xs text-[var(--acedra-text-secondary)]">
              Present: {s.records.filter((r) => r.status === 'present').length} · Late:{' '}
              {s.records.filter((r) => r.status === 'late').length} · Absent:{' '}
              {s.records.filter((r) => r.status === 'absent').length}
            </CardContent>
          </Card>
        ))}
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title="Create Attendance Session">
          <form onSubmit={createSession} className="space-y-4">
            <FormField label="Course">
              <Select
                value={courseId}
                onChange={(e) => setCourseId(e.target.value)}
                options={courses.map((c) => ({ value: c.id, label: `${c.code} — ${c.title}` }))}
              />
            </FormField>
            <FormField label="Session title" required>
              <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Week 4 Lecture" required />
            </FormField>
            {qrEnabled ? (
              <label className="flex items-center gap-2 text-xs">
                <input type="checkbox" checked={enableQr} onChange={(e) => setEnableQr(e.target.checked)} />
                Generate QR check-in code
              </label>
            ) : (
              <p className="text-xs text-[var(--acedra-text-muted)]">QR Attendance plugin is disabled; manual register active.</p>
            )}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit">Create Session</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(markOpen)} onOpenChange={(o) => !o && setMarkOpen(null)}>
        <DialogContent title={`Mark Attendance: ${markOpen?.title ?? ''}`}>
          <div className="space-y-2 max-h-80 overflow-y-auto text-xs">
            {roster.map((p) => (
              <div key={p.userId} className="flex items-center justify-between border-b border-[var(--acedra-border)] py-2">
                <div>
                  <p className="font-medium">{p.displayName}</p>
                  <p className="text-[var(--acedra-text-secondary)]">{p.email}</p>
                </div>
                <div className="flex gap-1">
                  {(['present', 'late', 'absent'] as const).map((st) => (
                    <Button
                      key={st}
                      size="sm"
                      variant="outline"
                      onClick={() => markOpen && markUser(markOpen.id, p.userId, st)}
                    >
                      {st}
                    </Button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
