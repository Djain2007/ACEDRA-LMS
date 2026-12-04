'use client';

import * as React from 'react';
import { Plus } from 'lucide-react';
import {
  Badge,
  Button,
  Checkbox,
  DataTable,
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

interface QuizRow {
  id: string;
  title: string;
  timeLimitMinutes: number | null;
  maxAttempts: number;
  passMarksPercent: string;
  negativeMarkingEnabled: boolean;
  course: { code: string; title: string } | null;
}

export default function TeachQuizzesPage() {
  const { toast } = useToast();
  const [quizzes, setQuizzes] = React.useState<QuizRow[] | null>(null);
  const [courses, setCourses] = React.useState<Array<{ id: string; code: string; title: string }>>([]);
  const [questions, setQuestions] = React.useState<Array<{ id: string; prompt: string; questionType: string }>>([]);
  const [open, setOpen] = React.useState(false);

  const [courseId, setCourseId] = React.useState('');
  const [title, setTitle] = React.useState('');
  const [timeLimit, setTimeLimit] = React.useState('30');
  const [maxAttempts, setMaxAttempts] = React.useState('2');
  const [negativeMarking, setNegativeMarking] = React.useState(false);
  const [selectedQIds, setSelectedQIds] = React.useState<string[]>([]);
  const [error, setError] = React.useState('');

  const load = React.useCallback(async () => {
    try {
      const [qRes, cRes, bRes] = await Promise.all([
        fetch('/api/v1/quizzes'),
        fetch('/api/v1/courses?scope=teaching'),
        fetch('/api/v1/question-banks'),
      ]);
      const [qD, cD, bD] = await Promise.all([qRes.json(), cRes.json(), bRes.json()]);
      if (!qRes.ok) setError(qD.error ?? 'Failed to load quizzes');
      else {
        setQuizzes(qD.quizzes ?? []);
        const cs = cD.courses ?? [];
        setCourses(cs);
        setQuestions(bD.questions ?? []);
        if (cs.length > 0 && !courseId) setCourseId(cs[0].id);
      }
    } catch {
      setError('Failed to fetch quizzes');
    }
  }, [courseId]);

  React.useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/v1/quizzes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        courseId,
        title,
        timeLimitMinutes: timeLimit ? Number(timeLimit) : null,
        maxAttempts: Number(maxAttempts) || 1,
        negativeMarkingEnabled: negativeMarking,
        questionIds: selectedQIds,
      }),
    });
    if (res.ok) {
      toast({ title: 'Quiz created', variant: 'success' });
      setOpen(false);
      setTitle('');
      setSelectedQIds([]);
      load();
    }
  };

  if (error) return <ErrorState description={error} onRetry={load} />;
  if (!quizzes) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Quizzes & Exams"
        description="Assemble timed quizzes from question banks with attempt rules and negative marking."
        actions={
          <Button size="sm" onClick={() => setOpen(true)} disabled={courses.length === 0}>
            <Plus className="h-4 w-4" /> New Quiz
          </Button>
        }
      />

      <DataTable
        data={quizzes}
        keyField={(q) => q.id}
        searchable
        searchFilter={(q, s) => q.title.toLowerCase().includes(s)}
        columns={[
          { key: 'title', header: 'Quiz', render: (q) => <span className="font-medium">{q.title}</span> },
          { key: 'course', header: 'Course', render: (q) => q.course ? `${q.course.code} — ${q.course.title}` : '—' },
          { key: 'time', header: 'Time Limit', render: (q) => (q.timeLimitMinutes ? `${q.timeLimitMinutes} min` : 'Untimed') },
          { key: 'attempts', header: 'Max Attempts', render: (q) => q.maxAttempts },
          {
            key: 'neg',
            header: 'Negative Marking',
            render: (q) => <Badge variant={q.negativeMarkingEnabled ? 'warning' : 'neutral'}>{q.negativeMarkingEnabled ? 'Enabled' : 'Off'}</Badge>,
          },
        ]}
      />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title="Create Quiz">
          <form onSubmit={handleCreate} className="space-y-4">
            <FormField label="Course">
              <Select
                value={courseId}
                onChange={(e) => setCourseId(e.target.value)}
                options={courses.map((c) => ({ value: c.id, label: `${c.code} — ${c.title}` }))}
              />
            </FormField>
            <FormField label="Quiz title" required>
              <Input value={title} onChange={(e) => setTitle(e.target.value)} required />
            </FormField>
            <div className="grid grid-cols-2 gap-3">
              <FormField label="Time limit (minutes)">
                <Input type="number" value={timeLimit} onChange={(e) => setTimeLimit(e.target.value)} />
              </FormField>
              <FormField label="Max attempts">
                <Input type="number" value={maxAttempts} onChange={(e) => setMaxAttempts(e.target.value)} />
              </FormField>
            </div>
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <Checkbox checked={negativeMarking} onCheckedChange={(c) => setNegativeMarking(Boolean(c))} />
              Enable negative marking on wrong answers
            </label>
            <div className="space-y-1.5">
              <p className="text-xs font-medium">Select Questions ({selectedQIds.length} selected)</p>
              <div className="max-h-40 overflow-y-auto rounded border border-[var(--acedra-border)] p-2 space-y-1.5 text-xs">
                {questions.map((q) => {
                  const checked = selectedQIds.includes(q.id);
                  return (
                    <label key={q.id} className="flex items-center gap-2 cursor-pointer">
                      <Checkbox
                        checked={checked}
                        onCheckedChange={() =>
                          setSelectedQIds((prev) => (checked ? prev.filter((id) => id !== q.id) : [...prev, q.id]))
                        }
                      />
                      <span className="truncate">{q.prompt}</span>
                    </label>
                  );
                })}
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit">Create Quiz</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
