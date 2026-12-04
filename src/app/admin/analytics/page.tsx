'use client';

import * as React from 'react';
import { BarChart } from '@/components/charts/Charts';
import { Card, CardContent, CardHeader, CardTitle, ErrorState, FormField, PageHeader, PageSkeleton, Select, StatCard } from '@/components/ui';

export default function AdminAnalyticsPage() {
  const [days, setDays] = React.useState('30');
  const [courseId, setCourseId] = React.useState('');
  const [courses, setCourses] = React.useState<Array<{ id: string; code: string; title: string }>>([]);
  const [data, setData] = React.useState<{
    summary: {
      totalUsers: number;
      activeUsersInWindow: number;
      totalEnrollments: number;
      completionRate: number;
      attendanceRate: number;
      quizPassRate: number;
      eventsCount: number;
    };
    coursePerformance: Array<{ label: string; value: number }>;
    activityByType: Array<{ label: string; value: number }>;
  } | null>(null);
  const [error, setError] = React.useState('');

  React.useEffect(() => {
    fetch('/api/v1/courses?scope=all')
      .then((r) => r.json())
      .then((d) => setCourses(d.courses ?? []))
      .catch(() => {});
  }, []);

  React.useEffect(() => {
    const qs = new URLSearchParams({ days });
    if (courseId) qs.set('courseId', courseId);
    fetch(`/api/v1/analytics?${qs.toString()}`)
      .then((r) => r.json())
      .then(setData)
      .catch(() => setError('Failed to load institutional analytics'));
  }, [days, courseId]);

  if (error) return <ErrorState description={error} />;
  if (!data) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Institution Analytics"
        description="Filterable enrollment, completion, attendance, and assessment performance derived from live database events."
      />

      <div className="flex flex-wrap gap-4">
        <FormField label="Time window">
          <Select
            value={days}
            onChange={(e) => setDays(e.target.value)}
            options={[
              { value: '7', label: 'Last 7 days' },
              { value: '30', label: 'Last 30 days' },
              { value: '90', label: 'Last 90 days' },
              { value: '365', label: 'Last 365 days' },
            ]}
          />
        </FormField>
        <FormField label="Course filter">
          <Select
            value={courseId}
            onChange={(e) => setCourseId(e.target.value)}
            options={[
              { value: '', label: 'All institutional courses' },
              ...courses.map((c) => ({ value: c.id, label: `${c.code} — ${c.title}` })),
            ]}
          />
        </FormField>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard label="Total Users" value={data.summary.totalUsers} />
        <StatCard label="Active Users" value={data.summary.activeUsersInWindow} />
        <StatCard label="Course Completion" value={`${data.summary.completionRate}%`} />
        <StatCard label="Attendance Rate" value={`${data.summary.attendanceRate}%`} />
        <StatCard label="Quiz Pass Rate" value={`${data.summary.quizPassRate}%`} />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Course Completion Progress (%)</CardTitle></CardHeader>
          <CardContent><BarChart data={data.coursePerformance} valueSuffix="%" /></CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Platform Learning Events</CardTitle></CardHeader>
          <CardContent><BarChart data={data.activityByType} /></CardContent>
        </Card>
      </div>
    </div>
  );
}
