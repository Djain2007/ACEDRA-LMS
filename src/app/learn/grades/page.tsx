'use client';

import * as React from 'react';
import { Badge, Card, CardContent, CardHeader, CardTitle, EmptyState, ErrorState, PageHeader, PageSkeleton } from '@/components/ui';

interface CourseGradeSummary {
  courseId: string;
  courseCode: string;
  courseTitle: string;
  percentage: number;
  letter: string;
  items: Array<{ id: string; title: string; maxPoints: number; score: number | null; feedback: string | null }>;
}

export default function StudentGradesPage() {
  const [courses, setCourses] = React.useState<CourseGradeSummary[] | null>(null);
  const [error, setError] = React.useState('');

  React.useEffect(() => {
    fetch('/api/v1/gradebook')
      .then((r) => r.json())
      .then((d) => setCourses(d.courses ?? []))
      .catch(() => setError('Failed to load grades'));
  }, []);

  if (error) return <ErrorState description={error} />;
  if (!courses) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <PageHeader title="Grades" description="Review your weighted course averages, individual assessment scores, and instructor feedback." />

      {courses.length === 0 ? (
        <EmptyState title="No grade records yet" description="Enroll in courses and complete assessments to see your gradebook." />
      ) : (
        <div className="space-y-4">
          {courses.map((c) => (
            <Card key={c.courseId}>
              <CardHeader>
                <div>
                  <CardTitle>{c.courseTitle}</CardTitle>
                  <p className="text-xs text-[var(--acedra-text-secondary)]">{c.courseCode}</p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold">{c.percentage}%</span>
                  <Badge variant="primary">{c.letter}</Badge>
                </div>
              </CardHeader>
              <CardContent>
                {c.items.length === 0 ? (
                  <p className="text-xs text-[var(--acedra-text-secondary)]">No graded items configured yet.</p>
                ) : (
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[var(--acedra-border)] text-[var(--acedra-text-secondary)]">
                        <th className="py-2 font-medium">Assessment</th>
                        <th className="py-2 font-medium">Score</th>
                        <th className="py-2 font-medium">Feedback</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--acedra-border)]">
                      {c.items.map((it) => (
                        <tr key={it.id}>
                          <td className="py-2.5 font-medium">{it.title}</td>
                          <td className="py-2.5">
                            {it.score !== null ? `${it.score} / ${it.maxPoints}` : 'Pending'}
                          </td>
                          <td className="py-2.5 text-[var(--acedra-text-secondary)]">{it.feedback ?? '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
