'use client';

import * as React from 'react';
import { Calendar } from 'lucide-react';
import { Badge, Card, CardContent, CardHeader, CardTitle, EmptyState, ErrorState, PageHeader, PageSkeleton } from '@/components/ui';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export default function StudentCalendarPage() {
  const [events, setEvents] = React.useState<Array<{ id: string; title: string; eventType: string; startsAt: string }>>([]);
  const [schedules, setSchedules] = React.useState<Array<{ id: string; title: string; dayOfWeek: number; startTime: string; endTime: string; deliveryType: string; locationOrUrl: string | null }>>([]);
  const [loaded, setLoaded] = React.useState(false);
  const [error, setError] = React.useState('');

  React.useEffect(() => {
    Promise.all([
      fetch('/api/v1/academic').then((r) => r.json()),
      fetch('/api/v1/attendance').then((r) => r.json()),
    ])
      .then(([aD, attD]) => {
        setEvents(aD.calendarEvents ?? []);
        setSchedules(attD.schedules ?? []);
        setLoaded(true);
      })
      .catch(() => setError('Failed to load calendar'));
  }, []);

  if (error) return <ErrorState description={error} />;
  if (!loaded) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <PageHeader title="Academic Calendar & Timetable" description="View weekly class schedules and upcoming institutional academic events." />

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Weekly Class Timetable</CardTitle>
          </CardHeader>
          <CardContent>
            {schedules.length === 0 ? (
              <EmptyState icon={<Calendar className="h-5 w-5" />} title="No scheduled classes" description="Class timings will appear here when scheduled by instructors." />
            ) : (
              <ul className="divide-y divide-[var(--acedra-border)] text-xs">
                {schedules.map((s) => (
                  <li key={s.id} className="flex items-center justify-between py-3">
                    <div>
                      <p className="font-semibold">{s.title}</p>
                      <p className="text-[var(--acedra-text-secondary)]">
                        {DAYS[s.dayOfWeek] ?? 'Scheduled'} · {s.startTime}–{s.endTime}
                      </p>
                    </div>
                    <Badge variant="neutral">{s.deliveryType}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Academic Calendar Events</CardTitle>
          </CardHeader>
          <CardContent>
            {events.length === 0 ? (
              <p className="text-xs text-[var(--acedra-text-secondary)]">No upcoming calendar events.</p>
            ) : (
              <ul className="divide-y divide-[var(--acedra-border)] text-xs">
                {events.map((ev) => (
                  <li key={ev.id} className="flex items-center justify-between py-3">
                    <div>
                      <p className="font-semibold">{ev.title}</p>
                      <p className="text-[var(--acedra-text-secondary)]">{new Date(ev.startsAt).toLocaleDateString()}</p>
                    </div>
                    <Badge variant="primary">{ev.eventType}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
