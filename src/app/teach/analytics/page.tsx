'use client';

import * as React from 'react';
import { BarChart } from '@/components/charts/Charts';
import { Card, CardContent, CardHeader, CardTitle, ErrorState, PageHeader, PageSkeleton, StatCard, Badge } from '@/components/ui';

interface AnalyticsPayload {
  summary: {
    totalCourses: number;
    totalEnrollments: number;
    completionRate: number;
    attendanceRate: number;
    quizPassRate: number;
    eventsCount: number;
  };
  coursePerformance: Array<{ label: string; value: number }>;
  activityByType: Array<{ label: string; value: number }>;
  atRiskLearners: Array<{ userId: string; displayName: string; email: string; courseTitle: string; progressPercent: number }>;
}

export default function TeachAnalyticsPage() {
  const [data, setData] = React.useState<AnalyticsPayload | null>(null);
  const [error, setError] = React.useState('');

  React.useEffect(() => {
    fetch('/api/v1/analytics')
      .then((r) => r.json())
      .then(setData)
      .catch(() => setError('Failed to load analytics'));
  }, []);

  if (error) return <ErrorState description={error} />;
  if (!data) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <PageHeader title="Course Analytics" description="Real-time engagement, assessment pass rates, and at-risk learner signals computed from persisted events." />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Enrollments" value={data.summary.totalEnrollments} />
        <StatCard label="Completion Rate" value={`${data.summary.completionRate}%`} />
        <StatCard label="Quiz Pass Rate" value={`${data.summary.quizPassRate}%`} />
        <StatCard label="Learning Events (30d)" value={data.summary.eventsCount} />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Average Progress by Course (%)</CardTitle></CardHeader>
          <CardContent><BarChart data={data.coursePerformance} valueSuffix="%" /></CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Learning Activity Breakdown</CardTitle></CardHeader>
          <CardContent><BarChart data={data.activityByType} /></CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader><CardTitle>At-Risk Learners (&lt; 30% progress)</CardTitle></CardHeader>
        <CardContent>
          {data.atRiskLearners.length === 0 ? (
            <p className="text-xs text-[var(--acedra-text-secondary)]">No at-risk learners detected.</p>
          ) : (
            <ul className="divide-y divide-[var(--acedra-border)] text-xs">
              {data.atRiskLearners.map((l) => (
                <li key={`${l.userId}-${l.courseTitle}`} className="flex items-center justify-between py-2.5">
                  <div>
                    <p className="font-medium">{l.displayName} ({l.email})</p>
                    <p className="text-[var(--acedra-text-secondary)]">{l.courseTitle}</p>
                  </div>
                  <Badge variant="warning">{l.progressPercent}% progress</Badge>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
