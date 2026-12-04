'use client';

import * as React from 'react';
import { MessageSquare, Pin, Plus } from 'lucide-react';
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
  Textarea,
} from '@/components/ui';
import { useToast } from '@/components/providers/ToastProvider';

interface DiscussionThread {
  id: string;
  title: string;
  body: string;
  authorName: string;
  isPinned: boolean;
  isLocked: boolean;
  course: { title: string; code: string } | null;
  posts: Array<{ id: string; body: string; authorName: string; createdAt: string }>;
  createdAt: string;
}

export default function StudentDiscussionsPage() {
  const { toast } = useToast();
  const [threads, setThreads] = React.useState<DiscussionThread[] | null>(null);
  const [error, setError] = React.useState('');
  const [open, setOpen] = React.useState(false);
  const [title, setTitle] = React.useState('');
  const [body, setBody] = React.useState('');
  const [replyText, setReplyText] = React.useState<Record<string, string>>({});

  const load = React.useCallback(async () => {
    try {
      const res = await fetch('/api/v1/discussions');
      const d = await res.json();
      if (!res.ok) setError(d.error ?? 'Failed to load discussions');
      else setThreads(d.discussions ?? []);
    } catch {
      setError('Failed to fetch discussions');
    }
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  const createThread = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/v1/discussions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'thread', title, body }),
    });
    if (res.ok) {
      toast({ title: 'Discussion started', variant: 'success' });
      setOpen(false);
      setTitle('');
      setBody('');
      load();
    }
  };

  const sendReply = async (discussionId: string) => {
    const text = replyText[discussionId]?.trim();
    if (!text) return;
    const res = await fetch('/api/v1/discussions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'reply', discussionId, body: text }),
    });
    if (res.ok) {
      setReplyText((p) => ({ ...p, [discussionId]: '' }));
      load();
    }
  };

  if (error) return <ErrorState description={error} onRetry={load} />;
  if (!threads) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Discussions"
        description="Participate in course forums and peer Q&A threads."
        actions={
          <Button size="sm" onClick={() => setOpen(true)}>
            <Plus className="h-4 w-4" />
            New Thread
          </Button>
        }
      />

      {threads.length === 0 ? (
        <EmptyState icon={<MessageSquare className="h-5 w-5" />} title="No discussion threads yet" description="Start a new topic for your class or institution." />
      ) : (
        <div className="space-y-4">
          {threads.map((t) => (
            <Card key={t.id}>
              <CardHeader>
                <div>
                  <CardTitle className="flex items-center gap-2">
                    {t.isPinned ? <Pin className="h-3.5 w-3.5 text-[var(--acedra-primary-interactive)]" /> : null}
                    {t.title}
                  </CardTitle>
                  <p className="mt-0.5 text-xs text-[var(--acedra-text-secondary)]">
                    By {t.authorName} {t.course ? `· ${t.course.code}` : ''}
                  </p>
                </div>
                {t.isLocked ? <Badge variant="warning">Locked</Badge> : null}
              </CardHeader>
              <CardContent className="space-y-4 text-xs">
                <p className="text-[var(--acedra-text-primary)] whitespace-pre-wrap">{t.body}</p>
                <div className="space-y-2 border-t border-[var(--acedra-border)] pt-3">
                  {t.posts.map((p) => (
                    <div key={p.id} className="rounded bg-[var(--acedra-surface-subtle)] px-3 py-2">
                      <span className="font-medium text-[var(--acedra-text-primary)]">{p.authorName}: </span>
                      <span className="text-[var(--acedra-text-secondary)]">{p.body}</span>
                    </div>
                  ))}
                  {!t.isLocked ? (
                    <div className="flex gap-2 pt-1">
                      <Input
                        placeholder="Write a reply..."
                        value={replyText[t.id] ?? ''}
                        onChange={(e) => setReplyText((prev) => ({ ...prev, [t.id]: e.target.value }))}
                      />
                      <Button size="sm" onClick={() => sendReply(t.id)}>
                        Reply
                      </Button>
                    </div>
                  ) : null}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title="Start Discussion Thread">
          <form onSubmit={createThread} className="space-y-4">
            <FormField label="Topic title" required>
              <Input value={title} onChange={(e) => setTitle(e.target.value)} required />
            </FormField>
            <FormField label="Message" required>
              <Textarea rows={4} value={body} onChange={(e) => setBody(e.target.value)} required />
            </FormField>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">Post Thread</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
