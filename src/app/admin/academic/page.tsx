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
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@/components/ui';
import { useToast } from '@/components/providers/ToastProvider';

interface AcademicPayload {
  years: Array<{ id: string; code: string; name: string; startDate: string; endDate: string; isCurrent: boolean }>;
  terms: Array<{ id: string; code: string; name: string; termType: string; startDate: string; endDate: string }>;
  programs: Array<{ id: string; code: string; name: string; durationLabel: string | null }>;
  cohorts: Array<{ id: string; code: string; name: string }>;
  classGroups: Array<{ id: string; name: string }>;
  calendarEvents: Array<{ id: string; title: string; eventType: string; startsAt: string }>;
}

export default function AdminAcademicPage() {
  const { toast } = useToast();
  const [data, setData] = React.useState<AcademicPayload | null>(null);
  const [error, setError] = React.useState('');
  const [modal, setModal] = React.useState<'year' | 'term' | 'program' | 'cohort' | 'event' | null>(null);

  const [name, setName] = React.useState('');
  const [code, setCode] = React.useState('');
  const [startDate, setStartDate] = React.useState('2026-09-01');
  const [endDate, setEndDate] = React.useState('2027-06-30');
  const [yearId, setYearId] = React.useState('');
  const [termType, setTermType] = React.useState<'semester' | 'term' | 'quarter' | 'intake' | 'batch'>('semester');

  const load = React.useCallback(async () => {
    try {
      const res = await fetch('/api/v1/academic');
      const d = await res.json();
      if (!res.ok) setError(d.error ?? 'Failed to load academic management');
      else {
        setData(d);
        if (d.years?.length && !yearId) setYearId(d.years[0].id);
      }
    } catch {
      setError('Failed to fetch academic data');
    }
  }, [yearId]);

  React.useEffect(() => {
    load();
  }, [load]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    let payload: Record<string, unknown> = {};
    if (modal === 'year') payload = { entity: 'year', name, code, startDate, endDate, isCurrent: true };
    if (modal === 'term') payload = { entity: 'term', academicYearId: yearId, termType, name, code, startDate, endDate };
    if (modal === 'program') payload = { entity: 'program', name, code };
    if (modal === 'cohort') payload = { entity: 'cohort', name, code };
    if (modal === 'event') payload = { entity: 'calendar_event', title: name, startsAt: startDate, eventType: 'academic' };

    const res = await fetch('/api/v1/academic', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      toast({ title: 'Academic record created', variant: 'success' });
      setModal(null);
      setName('');
      setCode('');
      load();
    } else {
      const d = await res.json();
      toast({ title: 'Creation failed', description: d.error, variant: 'error' });
    }
  };

  if (error) return <ErrorState description={error} onRetry={load} />;
  if (!data) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Academic Management"
        description="Configure academic years, semesters/terms/intakes/batches, programs, cohorts, and calendar events."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => setModal('year')}><Plus className="h-3.5 w-3.5" /> Year</Button>
            <Button variant="outline" size="sm" onClick={() => setModal('term')} disabled={data.years.length === 0}><Plus className="h-3.5 w-3.5" /> Term/Batch</Button>
            <Button variant="outline" size="sm" onClick={() => setModal('program')}><Plus className="h-3.5 w-3.5" /> Program</Button>
            <Button variant="outline" size="sm" onClick={() => setModal('cohort')}><Plus className="h-3.5 w-3.5" /> Cohort</Button>
            <Button size="sm" onClick={() => setModal('event')}><Plus className="h-3.5 w-3.5" /> Event</Button>
          </div>
        }
      />

      <Tabs defaultValue="periods">
        <TabsList>
          <TabsTrigger value="periods">Years & Terms ({data.years.length + data.terms.length})</TabsTrigger>
          <TabsTrigger value="programs">Programs & Cohorts ({data.programs.length + data.cohorts.length})</TabsTrigger>
          <TabsTrigger value="calendar">Academic Calendar ({data.calendarEvents.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="periods" className="grid gap-4 md:grid-cols-2">
          <Card>
            <CardHeader><CardTitle>Academic Years</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-xs">
              {data.years.map((y) => (
                <div key={y.id} className="flex items-center justify-between border-b border-[var(--acedra-border)] py-2">
                  <div>
                    <p className="font-semibold">{y.name}</p>
                    <p className="text-[var(--acedra-text-secondary)]">{y.code}</p>
                  </div>
                  {y.isCurrent ? <Badge variant="success">Current</Badge> : null}
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Semesters, Terms, Intakes & Batches</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-xs">
              {data.terms.map((t) => (
                <div key={t.id} className="flex items-center justify-between border-b border-[var(--acedra-border)] py-2">
                  <div>
                    <p className="font-semibold">{t.name}</p>
                    <p className="text-[var(--acedra-text-secondary)]">{t.code}</p>
                  </div>
                  <Badge variant="primary">{t.termType}</Badge>
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="programs" className="grid gap-4 md:grid-cols-2">
          <Card>
            <CardHeader><CardTitle>Programs</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-xs">
              {data.programs.map((p) => (
                <div key={p.id} className="flex justify-between border-b border-[var(--acedra-border)] py-2">
                  <span className="font-semibold">{p.name}</span>
                  <span className="text-[var(--acedra-text-secondary)]">{p.code}</span>
                </div>
              ))}
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Cohorts & Class Groups</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-xs">
              {data.cohorts.map((c) => (
                <div key={c.id} className="flex justify-between border-b border-[var(--acedra-border)] py-2">
                  <span className="font-semibold">{c.name}</span>
                  <span className="text-[var(--acedra-text-secondary)]">{c.code}</span>
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="calendar">
          <Card>
            <CardHeader><CardTitle>Institutional Calendar</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-xs">
              {data.calendarEvents.map((ev) => (
                <div key={ev.id} className="flex items-center justify-between border-b border-[var(--acedra-border)] py-2">
                  <span className="font-semibold">{ev.title}</span>
                  <div className="flex items-center gap-2">
                    <Badge variant="neutral">{ev.eventType}</Badge>
                    <span>{new Date(ev.startsAt).toLocaleDateString()}</span>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <Dialog open={Boolean(modal)} onOpenChange={(o) => !o && setModal(null)}>
        <DialogContent title={`Add ${modal ?? ''}`}>
          <form onSubmit={handleSubmit} className="space-y-4">
            {modal === 'term' ? (
              <>
                <FormField label="Academic Year">
                  <Select
                    value={yearId}
                    onChange={(e) => setYearId(e.target.value)}
                    options={data.years.map((y) => ({ value: y.id, label: y.name }))}
                  />
                </FormField>
                <FormField label="Period Type">
                  <Select
                    value={termType}
                    onChange={(e) => setTermType(e.target.value as typeof termType)}
                    options={[
                      { value: 'semester', label: 'Semester' },
                      { value: 'term', label: 'Term' },
                      { value: 'quarter', label: 'Quarter' },
                      { value: 'intake', label: 'Intake' },
                      { value: 'batch', label: 'Batch' },
                    ]}
                  />
                </FormField>
              </>
            ) : null}
            <FormField label={modal === 'event' ? 'Event title' : 'Name'} required>
              <Input value={name} onChange={(e) => setName(e.target.value)} required />
            </FormField>
            {modal !== 'event' ? (
              <FormField label="Code" required>
                <Input value={code} onChange={(e) => setCode(e.target.value)} required />
              </FormField>
            ) : null}
            {(modal === 'year' || modal === 'term' || modal === 'event') ? (
              <div className="grid grid-cols-2 gap-3">
                <FormField label="Start date">
                  <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
                </FormField>
                {modal !== 'event' ? (
                  <FormField label="End date">
                    <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
                  </FormField>
                ) : null}
              </div>
            ) : null}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setModal(null)}>Cancel</Button>
              <Button type="submit">Create</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
