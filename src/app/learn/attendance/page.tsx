'use client';

import * as React from 'react';
import { QrCode } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  ErrorState,
  Input,
  PageHeader,
  PageSkeleton,
  StatCard,
} from '@/components/ui';
import { useToast } from '@/components/providers/ToastProvider';

export default function StudentAttendancePage() {
  const { toast } = useToast();
  const [data, setData] = React.useState<{
    qrModuleEnabled: boolean;
    thresholdPercent: number;
    myRecords: Array<{ id: string; status: string; method: string; markedAt: string }>;
  } | null>(null);
  const [qrToken, setQrToken] = React.useState('');
  const [error, setError] = React.useState('');

  const load = React.useCallback(async () => {
    try {
      const res = await fetch('/api/v1/attendance');
      const d = await res.json();
      if (!res.ok) setError(d.error ?? 'Failed to load attendance');
      else setData(d);
    } catch {
      setError('Failed to fetch attendance');
    }
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  const checkIn = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/v1/attendance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'qr_checkin', qrToken: qrToken.trim() }),
    });
    const d = await res.json();
    if (!res.ok) {
      toast({ title: 'Check-in failed', description: d.error, variant: 'error' });
      return;
    }
    toast({ title: `Checked in to ${d.sessionTitle}`, variant: 'success' });
    setQrToken('');
    load();
  };

  if (error) return <ErrorState description={error} onRetry={load} />;
  if (!data) return <PageSkeleton />;

  const presentCount = data.myRecords.filter((r) => r.status === 'present' || r.status === 'late').length;
  const rate = data.myRecords.length > 0 ? Math.round((presentCount / data.myRecords.length) * 100) : 100;

  return (
    <div className="space-y-6">
      <PageHeader title="Attendance" description="View your attendance history and check in to active class sessions." />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Attendance Rate" value={`${rate}%`} hint={`Threshold: ${data.thresholdPercent}%`} />
        <StatCard label="Sessions Attended" value={presentCount} />
        <StatCard label="Total Recorded Sessions" value={data.myRecords.length} />
      </div>

      {data.qrModuleEnabled ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <QrCode className="h-4 w-4 text-[var(--acedra-primary-interactive)]" />
              QR Session Check-In
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={checkIn} className="flex flex-col gap-2 sm:flex-row sm:max-w-md">
              <Input
                value={qrToken}
                onChange={(e) => setQrToken(e.target.value)}
                placeholder="Enter session check-in code..."
                required
              />
              <Button type="submit">Check In</Button>
            </form>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Attendance History</CardTitle>
        </CardHeader>
        <CardContent>
          {data.myRecords.length === 0 ? (
            <EmptyState title="No attendance records yet" description="Your class check-ins will appear here." />
          ) : (
            <ul className="divide-y divide-[var(--acedra-border)] text-xs">
              {data.myRecords.map((r) => (
                <li key={r.id} className="flex items-center justify-between py-2.5">
                  <span>{new Date(r.markedAt).toLocaleString()} ({r.method})</span>
                  <Badge variant={r.status === 'present' ? 'success' : r.status === 'late' ? 'warning' : 'error'}>
                    {r.status}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
