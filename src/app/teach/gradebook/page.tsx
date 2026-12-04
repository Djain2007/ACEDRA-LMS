'use client';

import * as React from 'react';
import { Download } from 'lucide-react';
import {
  Badge,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  ErrorState,
  FormField,
  Input,
  PageHeader,
  PageSkeleton,
  Select,
} from '@/components/ui';
import { useToast } from '@/components/providers/ToastProvider';

interface GradebookPayload {
  items: Array<{ id: string; title: string; maxPoints: string }>;
  rows: Array<{
    userId: string;
    displayName: string;
    email: string;
    percentage: number;
    letter: string;
    scores: Record<string, number>;
  }>;
}

export default function TeachGradebookPage() {
  const { toast } = useToast();
  const [courses, setCourses] = React.useState<Array<{ id: string; code: string; title: string }>>([]);
  const [courseId, setCourseId] = React.useState('');
  const [book, setBook] = React.useState<GradebookPayload | null>(null);
  const [error, setError] = React.useState('');

  React.useEffect(() => {
    fetch('/api/v1/courses?scope=teaching')
      .then((r) => r.json())
      .then((d) => {
        const list = d.courses ?? [];
        setCourses(list);
        if (list.length > 0) setCourseId(list[0].id);
      })
      .catch(() => setError('Failed to load courses'));
  }, []);

  const loadBook = React.useCallback(async () => {
    if (!courseId) return;
    const res = await fetch(`/api/v1/gradebook?courseId=${courseId}`);
    const d = await res.json();
    if (res.ok) setBook(d);
  }, [courseId]);

  React.useEffect(() => {
    loadBook();
  }, [loadBook]);

  const updateScore = async (userId: string, gradeItemId: string, score: number) => {
    const res = await fetch('/api/v1/gradebook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'upsert_score', courseId, gradeItemId, userId, score }),
    });
    if (res.ok) {
      toast({ title: 'Grade updated', variant: 'success' });
      loadBook();
    }
  };

  if (error) return <ErrorState description={error} />;
  if (!courses) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Course Gradebook"
        description="Inspect weighted averages, edit scores inline with audit history, and export CSVs."
        actions={
          courseId ? (
            <a
              href={`/api/v1/gradebook?courseId=${courseId}&format=csv`}
              className="inline-flex h-8 items-center gap-1.5 rounded-[var(--acedra-radius-sm)] border border-[var(--acedra-border)] bg-[var(--acedra-surface)] px-3 text-xs font-medium hover:bg-[var(--acedra-surface-subtle)]"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </a>
          ) : null
        }
      />

      {courses.length > 0 ? (
        <div className="max-w-sm">
          <FormField label="Select course">
            <Select
              value={courseId}
              onChange={(e) => setCourseId(e.target.value)}
              options={courses.map((c) => ({ value: c.id, label: `${c.code} — ${c.title}` }))}
            />
          </FormField>
        </div>
      ) : null}

      {!book || book.rows.length === 0 ? (
        <EmptyState title="No gradebook rows" description="Enroll learners in this course to populate the gradebook matrix." />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>Grade Matrix</CardTitle>
          </CardHeader>
          <CardContent className="overflow-x-auto p-0">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[var(--acedra-border)] bg-[var(--acedra-surface-subtle)]">
                  <th className="px-4 py-2.5 font-medium">Student</th>
                  {book.items.map((it) => (
                    <th key={it.id} className="px-4 py-2.5 font-medium whitespace-nowrap">
                      {it.title} ({it.maxPoints})
                    </th>
                  ))}
                  <th className="px-4 py-2.5 font-medium">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--acedra-border)]">
                {book.rows.map((r) => (
                  <tr key={r.userId}>
                    <td className="px-4 py-2.5">
                      <p className="font-medium">{r.displayName}</p>
                      <p className="text-[11px] text-[var(--acedra-text-secondary)]">{r.email}</p>
                    </td>
                    {book.items.map((it) => (
                      <td key={it.id} className="px-4 py-2.5">
                        <Input
                          type="number"
                          className="h-7 w-20 text-xs"
                          defaultValue={r.scores[it.id] !== undefined ? String(r.scores[it.id]) : ''}
                          onBlur={(e) => {
                            if (e.target.value !== '') updateScore(r.userId, it.id, Number(e.target.value));
                          }}
                        />
                      </td>
                    ))}
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold">{r.percentage}%</span>
                        <Badge variant="primary">{r.letter}</Badge>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
