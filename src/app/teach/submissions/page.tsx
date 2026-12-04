'use client';

import * as React from 'react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  DataTable,
  Dialog,
  DialogContent,
  ErrorState,
  FormField,
  Input,
  PageHeader,
  PageSkeleton,
  Textarea,
} from '@/components/ui';
import { useToast } from '@/components/providers/ToastProvider';

interface SubmissionRow {
  id: string;
  assignmentTitle: string;
  courseTitle: string;
  studentName: string;
  studentEmail: string;
  submissionType: string;
  textContent: string | null;
  linkUrl: string | null;
  status: string;
  score: string | null;
  maxMarks: string;
  feedback: string | null;
  submittedAt: string;
}

interface PendingQuizAttempt {
  attemptId: string;
  quizId: string;
  quizTitle: string;
  studentName: string;
  studentEmail: string;
  answers: Array<{ questionId: string; prompt: string; marks: string; responseJson: unknown }>;
}

export default function TeachSubmissionsPage() {
  const { toast } = useToast();
  const [rows, setRows] = React.useState<SubmissionRow[] | null>(null);
  const [quizAttemptsPending, setQuizAttemptsPending] = React.useState<PendingQuizAttempt[]>([]);
  const [quizScores, setQuizScores] = React.useState<Record<string, string>>({});
  const [active, setActive] = React.useState<SubmissionRow | null>(null);
  const [score, setScore] = React.useState('');
  const [feedback, setFeedback] = React.useState('');
  const [error, setError] = React.useState('');

  const load = React.useCallback(async () => {
    try {
      const [res, quizRes] = await Promise.all([
        fetch('/api/v1/submissions'),
        fetch('/api/v1/quizzes?includePendingGrading=true'),
      ]);
      const d = await res.json();
      if (!res.ok) setError(d.error ?? 'Failed to load submissions');
      else setRows(d.submissions ?? []);
      if (quizRes.ok) {
        const qd = await quizRes.json();
        setQuizAttemptsPending(qd.pendingManualAttempts ?? []);
      }
    } catch {
      setError('Failed to fetch submissions');
    }
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  const gradeSubmission = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!active) return;
    const res = await fetch('/api/v1/submissions', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ submissionId: active.id, score: Number(score), feedback }),
    });
    if (res.ok) {
      toast({ title: 'Grade recorded and synced to gradebook', variant: 'success' });
      setActive(null);
      load();
    } else {
      toast({ title: 'Failed to save grade', variant: 'error' });
    }
  };

  const gradeQuizAttempt = async (attempt: PendingQuizAttempt) => {
    const scores = attempt.answers.map((a) => ({
      questionId: a.questionId,
      marksAwarded: Number(quizScores[`${attempt.attemptId}:${a.questionId}`] ?? 0),
    }));
    const res = await fetch(`/api/v1/quizzes/${attempt.quizId}/attempt`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ attemptId: attempt.attemptId, scores }),
    });
    if (res.ok) {
      toast({ title: 'Quiz essay scores recorded', variant: 'success' });
      load();
    } else {
      toast({ title: 'Failed to record quiz score', variant: 'error' });
    }
  };

  if (error) return <ErrorState description={error} onRetry={load} />;
  if (!rows) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <PageHeader title="Submissions & Grading" description="Review student assignment submissions, record scores, and provide feedback." />

      <DataTable
        data={rows}
        keyField={(r) => r.id}
        searchable
        searchFilter={(r, q) =>
          r.studentName.toLowerCase().includes(q) || r.assignmentTitle.toLowerCase().includes(q)
        }
        emptyTitle="No submissions received"
        emptyDescription="Learner assignment submissions will appear here for grading."
        columns={[
          {
            key: 'student',
            header: 'Learner',
            render: (r) => (
              <div>
                <p className="font-medium">{r.studentName}</p>
                <p className="text-xs text-[var(--acedra-text-secondary)]">{r.studentEmail}</p>
              </div>
            ),
          },
          { key: 'assign', header: 'Assignment', render: (r) => r.assignmentTitle },
          {
            key: 'status',
            header: 'Status',
            render: (r) => (
              <Badge variant={r.status === 'graded' ? 'success' : r.status === 'late' ? 'warning' : 'info'}>
                {r.status}
              </Badge>
            ),
          },
          {
            key: 'score',
            header: 'Score',
            render: (r) => (r.score !== null ? `${r.score} / ${r.maxMarks}` : '—'),
          },
          {
            key: 'action',
            header: 'Action',
            align: 'right',
            render: (r) => (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setActive(r);
                  setScore(r.score ?? '');
                  setFeedback(r.feedback ?? '');
                }}
              >
                Grade
              </Button>
            ),
          },
        ]}
      />

      <Dialog open={Boolean(active)} onOpenChange={(o) => !o && setActive(null)}>
        <DialogContent title={`Grade Submission: ${active?.studentName ?? ''}`}>
          {active ? (
            <form onSubmit={gradeSubmission} className="space-y-4">
              <div className="rounded bg-[var(--acedra-surface-subtle)] p-3 text-xs space-y-1">
                <p className="font-semibold">{active.assignmentTitle}</p>
                {active.textContent ? <p className="whitespace-pre-wrap">{active.textContent}</p> : null}
                {active.linkUrl ? (
                  <a href={active.linkUrl} target="_blank" rel="noreferrer" className="text-[var(--acedra-primary-interactive)] underline">
                    {active.linkUrl}
                  </a>
                ) : null}
              </div>
              <FormField label={`Score (out of ${active.maxMarks})`} required>
                <Input type="number" step="0.5" value={score} onChange={(e) => setScore(e.target.value)} required />
              </FormField>
              <FormField label="Feedback">
                <Textarea rows={4} value={feedback} onChange={(e) => setFeedback(e.target.value)} />
              </FormField>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setActive(null)}>Cancel</Button>
                <Button type="submit">Save Grade</Button>
              </div>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>

      {quizAttemptsPending.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Pending Quiz Essay / Long-Answer Grading ({quizAttemptsPending.length})</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {quizAttemptsPending.map((qa) => (
              <div key={qa.attemptId} className="rounded-[var(--acedra-radius-md)] border border-[var(--acedra-border)] p-4 text-xs space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="font-semibold text-[var(--acedra-text-primary)]">{qa.quizTitle}</p>
                    <p className="text-[var(--acedra-text-secondary)]">{qa.studentName} ({qa.studentEmail})</p>
                  </div>
                  <Button size="sm" onClick={() => gradeQuizAttempt(qa)}>
                    Save Quiz Essay Grades
                  </Button>
                </div>
                {qa.answers.map((ans) => (
                  <div key={ans.questionId} className="rounded bg-[var(--acedra-surface-subtle)] p-3 space-y-2">
                    <p className="font-medium">{ans.prompt} (Max {ans.marks} pts)</p>
                    <p className="whitespace-pre-wrap text-[var(--acedra-text-secondary)]">
                      {typeof ans.responseJson === 'string' ? ans.responseJson : JSON.stringify(ans.responseJson)}
                    </p>
                    <Input
                      type="number"
                      step="0.5"
                      min="0"
                      max={ans.marks}
                      placeholder={`Score (0-${ans.marks})`}
                      className="w-40"
                      value={quizScores[`${qa.attemptId}:${ans.questionId}`] ?? ''}
                      onChange={(e) =>
                        setQuizScores((prev) => ({
                          ...prev,
                          [`${qa.attemptId}:${ans.questionId}`]: e.target.value,
                        }))
                      }
                    />
                  </div>
                ))}
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
