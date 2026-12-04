'use client';

import * as React from 'react';
import { Plus } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Dialog,
  DialogContent,
  EmptyState,
  ErrorState,
  FormField,
  Input,
  PageHeader,
  PageSkeleton,
  Select,
  Textarea,
} from '@/components/ui';
import { useToast } from '@/components/providers/ToastProvider';

interface QuestionRow {
  id: string;
  questionType: string;
  prompt: string;
  marks: string;
  negativeMarks: string;
}

interface BankRow {
  id: string;
  title: string;
  description: string | null;
  questions: QuestionRow[];
}

export default function TeachQuestionBanksPage() {
  const { toast } = useToast();
  const [banks, setBanks] = React.useState<BankRow[] | null>(null);
  const [error, setError] = React.useState('');

  const [bankOpen, setBankOpen] = React.useState(false);
  const [bankTitle, setBankTitle] = React.useState('');

  const [qOpen, setQOpen] = React.useState(false);
  const [targetBankId, setTargetBankId] = React.useState('');
  const [qType, setQType] = React.useState('mcq');
  const [prompt, setPrompt] = React.useState('');
  const [marks, setMarks] = React.useState('2');
  const [negMarks, setNegMarks] = React.useState('0');
  const [optionsText, setOptionsText] = React.useState('Option A\nOption B\nOption C\nOption D');
  const [answerText, setAnswerText] = React.useState('0');

  const load = React.useCallback(async () => {
    try {
      const res = await fetch('/api/v1/question-banks');
      const d = await res.json();
      if (!res.ok) setError(d.error ?? 'Failed to load question banks');
      else {
        const list = (d.banks ?? []) as BankRow[];
        setBanks(list);
        if (list.length > 0 && !targetBankId) setTargetBankId(list[0]!.id);
      }
    } catch {
      setError('Failed to fetch question banks');
    }
  }, [targetBankId]);

  React.useEffect(() => {
    load();
  }, [load]);

  const createBank = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/v1/question-banks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'bank', title: bankTitle }),
    });
    if (res.ok) {
      toast({ title: 'Question bank created', variant: 'success' });
      setBankOpen(false);
      setBankTitle('');
      load();
    }
  };

  const createQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    const options = optionsText.split('\n').map((s) => s.trim()).filter(Boolean);
    let configJson: Record<string, unknown> = {};
    if (qType === 'mcq' || qType === 'true_false') {
      configJson = { options: qType === 'true_false' ? ['True', 'False'] : options, correctIndex: Number(answerText) || 0 };
    } else if (qType === 'multi_select') {
      configJson = {
        options,
        correctIndices: answerText.split(',').map((s) => Number(s.trim())).filter((n) => !Number.isNaN(n)),
      };
    } else if (qType === 'numerical') {
      configJson = { correctNumber: Number(answerText), tolerance: 0.01 };
    } else if (qType === 'short_answer' || qType === 'fill_blank') {
      configJson = { acceptedAnswers: answerText.split(',').map((s) => s.trim()) };
    }

    const res = await fetch('/api/v1/question-banks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: 'question',
        bankId: targetBankId,
        questionType: qType,
        prompt,
        marks: Number(marks) || 1,
        negativeMarks: Number(negMarks) || 0,
        configJson,
      }),
    });
    if (res.ok) {
      toast({ title: 'Question added to bank', variant: 'success' });
      setQOpen(false);
      setPrompt('');
      load();
    }
  };

  if (error) return <ErrorState description={error} onRetry={load} />;
  if (!banks) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Question Banks"
        description="Build reusable assessment items supporting 11 question formats and negative marking."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => setBankOpen(true)}>
              <Plus className="h-4 w-4" /> New Bank
            </Button>
            <Button size="sm" onClick={() => setQOpen(true)} disabled={banks.length === 0}>
              <Plus className="h-4 w-4" /> Add Question
            </Button>
          </>
        }
      />

      {banks.length === 0 ? (
        <EmptyState title="No question banks yet" description="Create a question bank to start authoring quiz questions." />
      ) : (
        <div className="space-y-4">
          {banks.map((b) => (
            <Card key={b.id}>
              <CardHeader>
                <CardTitle>{b.title}</CardTitle>
                <Badge variant="neutral">{b.questions.length} items</Badge>
              </CardHeader>
              <CardContent>
                {b.questions.length === 0 ? (
                  <p className="text-xs text-[var(--acedra-text-secondary)]">No questions in this bank yet.</p>
                ) : (
                  <ul className="divide-y divide-[var(--acedra-border)] text-xs">
                    {b.questions.map((q) => (
                      <li key={q.id} className="flex items-center justify-between py-2.5 gap-3">
                        <span className="font-medium text-[var(--acedra-text-primary)]">{q.prompt}</span>
                        <div className="flex items-center gap-2 shrink-0">
                          <Badge variant="primary">{q.questionType}</Badge>
                          <span className="text-[var(--acedra-text-secondary)]">{q.marks} pts</span>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={bankOpen} onOpenChange={setBankOpen}>
        <DialogContent title="Create Question Bank">
          <form onSubmit={createBank} className="space-y-4">
            <FormField label="Bank title" required>
              <Input value={bankTitle} onChange={(e) => setBankTitle(e.target.value)} required />
            </FormField>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setBankOpen(false)}>Cancel</Button>
              <Button type="submit">Create Bank</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={qOpen} onOpenChange={setQOpen}>
        <DialogContent title="Add Question">
          <form onSubmit={createQuestion} className="space-y-4">
            <FormField label="Question Bank">
              <Select
                value={targetBankId}
                onChange={(e) => setTargetBankId(e.target.value)}
                options={banks.map((b) => ({ value: b.id, label: b.title }))}
              />
            </FormField>
            <FormField label="Question Type">
              <Select
                value={qType}
                onChange={(e) => setQType(e.target.value)}
                options={[
                  { value: 'mcq', label: 'Multiple Choice (Single)' },
                  { value: 'multi_select', label: 'Multiple Select' },
                  { value: 'true_false', label: 'True / False' },
                  { value: 'short_answer', label: 'Short Answer' },
                  { value: 'fill_blank', label: 'Fill in the Blanks' },
                  { value: 'numerical', label: 'Numerical' },
                  { value: 'long_answer', label: 'Long Answer' },
                  { value: 'essay', label: 'Essay (Manual Grade)' },
                  { value: 'matching', label: 'Matching' },
                  { value: 'ordering', label: 'Ordering' },
                  { value: 'file_response', label: 'File Response' },
                ]}
              />
            </FormField>
            <FormField label="Question prompt" required>
              <Textarea rows={3} value={prompt} onChange={(e) => setPrompt(e.target.value)} required />
            </FormField>
            <div className="grid grid-cols-2 gap-3">
              <FormField label="Marks">
                <Input type="number" step="0.5" value={marks} onChange={(e) => setMarks(e.target.value)} />
              </FormField>
              <FormField label="Negative marks">
                <Input type="number" step="0.25" value={negMarks} onChange={(e) => setNegMarks(e.target.value)} />
              </FormField>
            </div>
            {(qType === 'mcq' || qType === 'multi_select') && (
              <FormField label="Options (one per line)">
                <Textarea rows={4} value={optionsText} onChange={(e) => setOptionsText(e.target.value)} />
              </FormField>
            )}
            <FormField
              label="Correct answer"
              hint={qType === 'mcq' ? 'Zero-based option index (e.g. 0)' : 'Comma-separated values or index'}
            >
              <Input value={answerText} onChange={(e) => setAnswerText(e.target.value)} />
            </FormField>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setQOpen(false)}>Cancel</Button>
              <Button type="submit">Add Question</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
