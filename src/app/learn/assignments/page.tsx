'use client';

import * as React from 'react';
import { Upload } from 'lucide-react';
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

interface AssignmentItem {
  id: string;
  title: string;
  instructions: string;
  dueAt: string | null;
  maxMarks: string;
  course: { title: string; code: string } | null;
}

interface SubmissionItem {
  id: string;
  assignmentId: string;
  status: string;
  score: string | null;
  feedback: string | null;
  attemptNumber: number;
  submittedAt: string;
}

export default function StudentAssignmentsPage() {
  const { toast } = useToast();
  const [assignments, setAssignments] = React.useState<AssignmentItem[] | null>(null);
  const [submissions, setSubmissions] = React.useState<SubmissionItem[]>([]);
  const [error, setError] = React.useState('');

  const [activeAssign, setActiveAssign] = React.useState<AssignmentItem | null>(null);
  const [subType, setSubType] = React.useState<'text' | 'link' | 'file' | 'media'>('text');
  const [textContent, setTextContent] = React.useState('');
  const [linkUrl, setLinkUrl] = React.useState('');
  const [uploadedFileId, setUploadedFileId] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  const load = React.useCallback(async () => {
    setError('');
    try {
      const [aRes, sRes] = await Promise.all([fetch('/api/v1/assignments'), fetch('/api/v1/submissions')]);
      const [aD, sD] = await Promise.all([aRes.json(), sRes.json()]);
      if (!aRes.ok) setError(aD.error ?? 'Failed to load assignments');
      else {
        setAssignments(aD.assignments ?? []);
        setSubmissions(sD.submissions ?? []);
      }
    } catch {
      setError('Failed to fetch assignments');
    }
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  const handleFileUpload = async (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    const res = await fetch('/api/v1/files', { method: 'POST', body: fd });
    const d = await res.json();
    if (res.ok) {
      setUploadedFileId(d.file.id);
      toast({ title: `Uploaded ${d.file.originalName}`, variant: 'success' });
    } else {
      toast({ title: 'Upload failed', description: d.error, variant: 'error' });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeAssign) return;
    setSubmitting(true);
    const res = await fetch('/api/v1/submissions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        assignmentId: activeAssign.id,
        submissionType: subType,
        textContent: subType === 'text' ? textContent : undefined,
        linkUrl: subType === 'link' ? linkUrl : undefined,
        fileIds: uploadedFileId ? [uploadedFileId] : [],
      }),
    });
    const d = await res.json();
    setSubmitting(false);
    if (!res.ok) {
      toast({ title: 'Submission failed', description: d.error, variant: 'error' });
      return;
    }
    toast({ title: 'Assignment submitted', variant: 'success' });
    setActiveAssign(null);
    setTextContent('');
    setLinkUrl('');
    setUploadedFileId(null);
    load();
  };

  if (error) return <ErrorState description={error} onRetry={load} />;
  if (!assignments) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <PageHeader title="Assignments" description="View assignment instructions, submit coursework, and review instructor feedback." />

      {assignments.length === 0 ? (
        <EmptyState title="No assignments published" description="Assignments from your enrolled courses will appear here." />
      ) : (
        <div className="space-y-4">
          {assignments.map((a) => {
            const latestSub = submissions.find((s) => s.assignmentId === a.id);
            return (
              <Card key={a.id}>
                <CardHeader>
                  <div>
                    <CardTitle>{a.title}</CardTitle>
                    <p className="mt-0.5 text-xs text-[var(--acedra-text-secondary)]">
                      {a.course?.code} · {a.course?.title} · Max marks: {a.maxMarks}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {latestSub ? (
                      <Badge variant={latestSub.status === 'graded' ? 'success' : 'info'}>
                        {latestSub.status === 'graded'
                          ? `Graded: ${latestSub.score}/${a.maxMarks}`
                          : `Submitted (Attempt #${latestSub.attemptNumber})`}
                      </Badge>
                    ) : (
                      <Badge variant="warning">Pending</Badge>
                    )}
                    <Button size="sm" onClick={() => setActiveAssign(a)}>
                      {latestSub ? 'Resubmit' : 'Submit Work'}
                    </Button>
                  </div>
                </CardHeader>
                <CardContent className="space-y-2 text-xs">
                  <p className="text-[var(--acedra-text-secondary)] whitespace-pre-wrap">{a.instructions || 'No extra instructions provided.'}</p>
                  {a.dueAt ? (
                    <p className="text-[var(--acedra-text-muted)]">Due: {new Date(a.dueAt).toLocaleString()}</p>
                  ) : null}
                  {latestSub?.feedback ? (
                    <div className="mt-2 rounded-[var(--acedra-radius-sm)] border border-[var(--acedra-border)] bg-[var(--acedra-surface-subtle)] p-3">
                      <p className="font-medium text-[var(--acedra-text-primary)]">Instructor Feedback:</p>
                      <p className="mt-0.5 text-[var(--acedra-text-secondary)]">{latestSub.feedback}</p>
                    </div>
                  ) : null}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog open={Boolean(activeAssign)} onOpenChange={(o) => !o && setActiveAssign(null)}>
        <DialogContent title={`Submit: ${activeAssign?.title ?? ''}`}>
          <form onSubmit={handleSubmit} className="space-y-4">
            <FormField label="Submission format">
              <Select
                value={subType}
                onChange={(e) => setSubType(e.target.value as 'text' | 'link' | 'file' | 'media')}
                options={[
                  { value: 'text', label: 'Written Text Response' },
                  { value: 'link', label: 'External URL / Repository Link' },
                  { value: 'file', label: 'File Upload (PDF, Document, Archive)' },
                  { value: 'media', label: 'Media Attachment' },
                ]}
              />
            </FormField>

            {subType === 'text' ? (
              <FormField label="Response" required>
                <Textarea rows={6} value={textContent} onChange={(e) => setTextContent(e.target.value)} required />
              </FormField>
            ) : null}

            {subType === 'link' ? (
              <FormField label="Submission URL" required>
                <Input type="url" value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} placeholder="https://..." required />
              </FormField>
            ) : null}

            {(subType === 'file' || subType === 'media') ? (
              <FormField label="Upload file" required>
                <label className="flex cursor-pointer items-center gap-2 rounded-[var(--acedra-radius-sm)] border border-dashed border-[var(--acedra-border)] p-4 text-xs hover:bg-[var(--acedra-surface-subtle)]">
                  <Upload className="h-4 w-4" />
                  <span>{uploadedFileId ? 'File uploaded and attached' : 'Choose file to upload...'}</span>
                  <input
                    type="file"
                    className="hidden"
                    onChange={(e) => e.target.files?.[0] && handleFileUpload(e.target.files[0])}
                  />
                </label>
              </FormField>
            ) : null}

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setActiveAssign(null)}>
                Cancel
              </Button>
              <Button type="submit" loading={submitting}>
                Submit Assignment
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
