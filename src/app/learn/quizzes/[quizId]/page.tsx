'use client';

import * as React from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { Clock } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  ErrorState,
  Input,
  PageHeader,
  PageSkeleton,
  Textarea,
} from '@/components/ui';
import { useToast } from '@/components/providers/ToastProvider';

interface QuizQuestionItem {
  id: string;
  questionType: string;
  prompt: string;
  marks: string;
  negativeMarks: string;
  configJson: Record<string, unknown>;
}

interface AttemptRow {
  id: string;
  attemptNumber: number;
  score: string;
  maxScore: string;
  passed: boolean;
  status: string;
  submittedAt: string | null;
}

export default function StudentQuizRunnerPage() {
  const { quizId } = useParams<{ quizId: string }>();
  const { toast } = useToast();
  const [quiz, setQuiz] = React.useState<{
    id: string;
    title: string;
    description: string | null;
    timeLimitMinutes: number | null;
    maxAttempts: number;
    negativeMarkingEnabled: boolean;
  } | null>(null);
  const [questions, setQuestions] = React.useState<QuizQuestionItem[]>([]);
  const [attempts, setAttempts] = React.useState<AttemptRow[]>([]);
  const [answers, setAnswers] = React.useState<Record<string, unknown>>({});
  const [secondsLeft, setSecondsLeft] = React.useState<number | null>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState('');

  const load = React.useCallback(async () => {
    setError('');
    try {
      const res = await fetch(`/api/v1/quizzes?quizId=${quizId}`);
      const d = await res.json();
      if (!res.ok) setError(d.error ?? 'Failed to load quiz');
      else {
        setQuiz(d.quiz);
        setQuestions(d.questions ?? []);
        setAttempts(d.attempts ?? []);
        if (d.quiz?.timeLimitMinutes && secondsLeft === null) {
          setSecondsLeft(d.quiz.timeLimitMinutes * 60);
        }
      }
    } catch {
      setError('Failed to fetch quiz');
    }
  }, [quizId, secondsLeft]);

  React.useEffect(() => {
    load();
  }, [load]);

  React.useEffect(() => {
    if (secondsLeft === null || secondsLeft <= 0) return;
    const t = setInterval(() => setSecondsLeft((s) => (s && s > 0 ? s - 1 : 0)), 1000);
    return () => clearInterval(t);
  }, [secondsLeft]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    const res = await fetch(`/api/v1/quizzes/${quizId}/attempt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ answers }),
    });
    const d = await res.json();
    setSubmitting(false);
    if (!res.ok) {
      toast({ title: 'Could not submit quiz', description: d.error, variant: 'error' });
      return;
    }
    toast({
      title: `Quiz submitted: ${d.attempt.score}/${d.attempt.maxScore}`,
      variant: d.attempt.passed ? 'success' : 'warning',
    });
    load();
  };

  if (error) return <ErrorState description={error} onRetry={load} />;
  if (!quiz) return <PageSkeleton />;

  const canAttempt = attempts.length < quiz.maxAttempts;

  return (
    <div className="space-y-6">
      <PageHeader
        title={quiz.title}
        description={quiz.description ?? 'Complete all items below and submit your attempt.'}
        actions={
          <div className="flex items-center gap-2">
            {secondsLeft !== null && canAttempt ? (
              <Badge variant={secondsLeft < 60 ? 'error' : 'info'}>
                <Clock className="h-3.5 w-3.5" />
                {Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, '0')}
              </Badge>
            ) : null}
            <Link
              href="/learn/quizzes"
              className="inline-flex h-8 items-center rounded-[var(--acedra-radius-sm)] border border-[var(--acedra-border)] px-3 text-xs font-medium"
            >
              Back to Quizzes
            </Link>
          </div>
        }
      />

      {attempts.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Attempt History</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {attempts.map((a) => (
              <div key={a.id} className="flex items-center justify-between border-b border-[var(--acedra-border)] pb-2 last:border-0 last:pb-0">
                <span>Attempt #{a.attemptNumber}</span>
                <div className="flex items-center gap-2">
                  <span className="font-medium">
                    {a.score} / {a.maxScore}
                  </span>
                  <Badge variant={a.passed ? 'success' : 'error'}>{a.passed ? 'Passed' : 'Did not pass'}</Badge>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      {canAttempt ? (
        <form onSubmit={handleSubmit} className="space-y-4">
          {questions.map((q, idx) => {
            const opts = Array.isArray(q.configJson.options) ? (q.configJson.options as string[]) : [];
            const val = answers[q.id];
            return (
              <Card key={q.id}>
                <CardHeader>
                  <CardTitle className="text-sm">
                    {idx + 1}. {q.prompt}
                  </CardTitle>
                  <Badge variant="neutral">
                    {q.marks} pts {quiz.negativeMarkingEnabled && Number(q.negativeMarks) > 0 ? `(-${q.negativeMarks})` : ''}
                  </Badge>
                </CardHeader>
                <CardContent className="space-y-2 text-xs">
                  {(q.questionType === 'mcq' || q.questionType === 'true_false') && (
                    <div className="space-y-1.5">
                      {opts.map((opt, optIdx) => (
                        <label key={optIdx} className="flex items-center gap-2 cursor-pointer py-1">
                          <input
                            type="radio"
                            name={`q-${q.id}`}
                            checked={val === optIdx}
                            onChange={() => setAnswers((prev) => ({ ...prev, [q.id]: optIdx }))}
                          />
                          <span>{opt}</span>
                        </label>
                      ))}
                    </div>
                  )}

                  {q.questionType === 'multi_select' && (
                    <div className="space-y-1.5">
                      {opts.map((opt, optIdx) => {
                        const arr = Array.isArray(val) ? (val as number[]) : [];
                        const checked = arr.includes(optIdx);
                        return (
                          <label key={optIdx} className="flex items-center gap-2 cursor-pointer py-1">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => {
                                const next = checked ? arr.filter((i) => i !== optIdx) : [...arr, optIdx];
                                setAnswers((prev) => ({ ...prev, [q.id]: next }));
                              }}
                            />
                            <span>{opt}</span>
                          </label>
                        );
                      })}
                    </div>
                  )}

                  {(q.questionType === 'short_answer' || q.questionType === 'fill_blank' || q.questionType === 'numerical') && (
                    <Input
                      type={q.questionType === 'numerical' ? 'number' : 'text'}
                      value={String(val ?? '')}
                      onChange={(e) => setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                      placeholder="Enter your answer..."
                    />
                  )}

                  {(q.questionType === 'long_answer' || q.questionType === 'essay') && (
                    <Textarea
                      rows={5}
                      value={String(val ?? '')}
                      onChange={(e) => setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                      placeholder="Write your full response..."
                    />
                  )}
                </CardContent>
              </Card>
            );
          })}

          <div className="flex justify-end">
            <Button type="submit" loading={submitting} disabled={questions.length === 0}>
              Submit Quiz Attempt
            </Button>
          </div>
        </form>
      ) : (
        <Card>
          <CardContent className="text-xs text-[var(--acedra-text-secondary)]">
            You have used all {quiz.maxAttempts} permitted attempts for this quiz.
          </CardContent>
        </Card>
      )}
    </div>
  );
}
