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
  ErrorState,
  FormField,
  Input,
  PageHeader,
  PageSkeleton,
  Select,
} from '@/components/ui';
import { useToast } from '@/components/providers/ToastProvider';

export default function AdminAssessmentsPage() {
  const { toast } = useToast();
  const [scales, setScales] = React.useState<Array<{ id: string; name: string; scaleType: string; isDefault: boolean; bandsJson: Array<{ label: string; minPercent: number; maxPercent: number }> }> | null>(null);
  const [quizzes, setQuizzes] = React.useState<Array<{ id: string; title: string; maxAttempts: number; passMarksPercent: string }>>([]);
  const [open, setOpen] = React.useState(false);
  const [scaleName, setScaleName] = React.useState('');
  const [scaleType, setScaleType] = React.useState<'letter' | 'percentage' | 'points' | 'custom'>('letter');
  const [error, setError] = React.useState('');

  const load = React.useCallback(async () => {
    try {
      const [sRes, qRes] = await Promise.all([fetch('/api/v1/grading-scales'), fetch('/api/v1/quizzes')]);
      const [sD, qD] = await Promise.all([sRes.json(), qRes.json()]);
      setScales(sD.scales ?? []);
      setQuizzes(qD.quizzes ?? []);
    } catch {
      setError('Failed to load assessments & grading scales');
    }
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  const createScale = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/v1/grading-scales', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: scaleName,
        scaleType,
        isDefault: false,
        bandsJson: [
          { label: 'Distinction', minPercent: 85, maxPercent: 100 },
          { label: 'Merit', minPercent: 70, maxPercent: 84.99 },
          { label: 'Pass', minPercent: 50, maxPercent: 69.99 },
          { label: 'Fail', minPercent: 0, maxPercent: 49.99 },
        ],
      }),
    });
    if (res.ok) {
      toast({ title: 'Grading scale created', variant: 'success' });
      setOpen(false);
      setScaleName('');
      load();
    }
  };

  if (error) return <ErrorState description={error} />;
  if (!scales) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Assessments & Grading Scales"
        description="Configure institutional grading schemes and monitor quizzes across departments."
        actions={
          <Button size="sm" onClick={() => setOpen(true)}>
            <Plus className="h-4 w-4" /> New Grading Scale
          </Button>
        }
      />

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Institutional Grading Scales</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            {scales.map((s) => (
              <div key={s.id} className="rounded border border-[var(--acedra-border)] p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold">{s.name}</span>
                  <div className="flex gap-1">
                    <Badge variant="neutral">{s.scaleType}</Badge>
                    {s.isDefault ? <Badge variant="success">Default</Badge> : null}
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {s.bandsJson.map((b) => (
                    <Badge key={b.label} variant="primary">
                      {b.label}: {b.minPercent}–{b.maxPercent}%
                    </Badge>
                  ))}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Published Quizzes ({quizzes.length})</CardTitle>
          </CardHeader>
          <CardContent>
            {quizzes.length === 0 ? (
              <p className="text-xs text-[var(--acedra-text-secondary)]">No quizzes published yet.</p>
            ) : (
              <ul className="divide-y divide-[var(--acedra-border)] text-xs">
                {quizzes.map((q) => (
                  <li key={q.id} className="flex items-center justify-between py-2.5">
                    <span className="font-medium">{q.title}</span>
                    <span className="text-[var(--acedra-text-secondary)]">Pass: {q.passMarksPercent}%</span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title="Create Grading Scale">
          <form onSubmit={createScale} className="space-y-4">
            <FormField label="Scale name" required>
              <Input value={scaleName} onChange={(e) => setScaleName(e.target.value)} required />
            </FormField>
            <FormField label="Scale type">
              <Select
                value={scaleType}
                onChange={(e) => setScaleType(e.target.value as typeof scaleType)}
                options={[
                  { value: 'letter', label: 'Letter Grades' },
                  { value: 'percentage', label: 'Percentage' },
                  { value: 'points', label: 'Points' },
                  { value: 'custom', label: 'Custom Institutional Scheme' },
                ]}
              />
            </FormField>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit">Create Scale</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
