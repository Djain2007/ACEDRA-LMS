'use client';

import * as React from 'react';
import Link from 'next/link';
import { CheckSquare } from 'lucide-react';
import { Badge, Card, CardContent, CardHeader, CardTitle, EmptyState, ErrorState, PageHeader, PageSkeleton } from '@/components/ui';

interface QuizRow {
  id: string;
  title: string;
  description: string | null;
  timeLimitMinutes: number | null;
  maxAttempts: number;
  passMarksPercent: string;
  course: { title: string; code: string } | null;
  myAttempts: Array<{ id: string; score: string; maxScore: string; passed: boolean; attemptNumber: number }>;
}

export default function StudentQuizzesPage() {
  const [quizzes, setQuizzes] = React.useState<QuizRow[] | null>(null);
  const [error, setError] = React.useState('');

  React.useEffect(() => {
    fetch('/api/v1/quizzes')
      .then((r) => r.json())
      .then((d) => setQuizzes(d.quizzes ?? []))
      .catch(() => setError('Failed to load quizzes'));
  }, []);

  if (error) return <ErrorState description={error} />;
  if (!quizzes) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <PageHeader title="Quizzes & Examinations" description="Launch timed assessments and review past attempt scores." />

      {quizzes.length === 0 ? (
        <EmptyState icon={<CheckSquare className="h-5 w-5" />} title="No quizzes available" description="Published course quizzes and exams will appear here." />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {quizzes.map((q) => {
            const latest = q.myAttempts[q.myAttempts.length - 1];
            const remaining = Math.max(0, q.maxAttempts - q.myAttempts.length);
            return (
              <Card key={q.id}>
                <CardHeader>
                  <div>
                    <CardTitle>{q.title}</CardTitle>
                    <p className="text-xs text-[var(--acedra-text-secondary)]">
                      {q.course?.code} · {q.course?.title}
                    </p>
                  </div>
                  {latest ? (
                    <Badge variant={latest.passed ? 'success' : 'warning'}>
                      Score: {latest.score}/{latest.maxScore}
                    </Badge>
                  ) : (
                    <Badge variant="neutral">Not attempted</Badge>
                  )}
                </CardHeader>
                <CardContent className="space-y-3 text-xs">
                  <p className="text-[var(--acedra-text-secondary)]">{q.description ?? 'Assessment quiz.'}</p>
                  <div className="flex flex-wrap gap-3 text-[var(--acedra-text-muted)]">
                    <span>Time limit: {q.timeLimitMinutes ? `${q.timeLimitMinutes} min` : 'Untimed'}</span>
                    <span>Pass mark: {q.passMarksPercent}%</span>
                    <span>Attempts left: {remaining}</span>
                  </div>
                  <Link
                    href={`/learn/quizzes/${q.id}`}
                    className="inline-flex h-8 items-center rounded-[var(--acedra-radius-sm)] bg-[var(--acedra-primary-interactive)] px-3.5 text-xs font-medium text-[var(--acedra-primary-foreground)] hover:bg-[var(--acedra-primary-hover)]"
                  >
                    {remaining > 0 ? 'Start / Continue Quiz' : 'View Attempt History'}
                  </Link>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
