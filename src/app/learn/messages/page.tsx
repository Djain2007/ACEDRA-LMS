'use client';

import * as React from 'react';
import { Mail, Plus, Send } from 'lucide-react';
import {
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

interface ThreadDto {
  id: string;
  subject: string;
  participants: Array<{ userId: string; displayName: string; email: string }>;
  messages: Array<{ id: string; senderId: string; senderName: string; body: string; createdAt: string }>;
}

export default function StudentMessagesPage() {
  const { toast } = useToast();
  const [threads, setThreads] = React.useState<ThreadDto[] | null>(null);
  const [directory, setDirectory] = React.useState<Array<{ id: string; displayName: string; email: string }>>([]);
  const [activeId, setActiveId] = React.useState('');
  const [reply, setReply] = React.useState('');
  const [composeOpen, setComposeOpen] = React.useState(false);
  const [recipientId, setRecipientId] = React.useState('');
  const [subject, setSubject] = React.useState('');
  const [body, setBody] = React.useState('');
  const [error, setError] = React.useState('');

  const load = React.useCallback(async () => {
    try {
      const res = await fetch('/api/v1/messages');
      const d = await res.json();
      if (!res.ok) setError(d.error ?? 'Failed to load messages');
      else {
        const ts = (d.threads ?? []) as ThreadDto[];
        setThreads(ts);
        setDirectory(d.directory ?? []);
        if (ts.length > 0 && !activeId) setActiveId(ts[0]!.id);
        if ((d.directory ?? []).length > 0 && !recipientId) setRecipientId(d.directory[0].id);
      }
    } catch {
      setError('Failed to fetch messages');
    }
  }, [activeId, recipientId]);

  React.useEffect(() => {
    load();
  }, [load]);

  const sendNew = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/v1/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'new_thread', recipientUserId: recipientId, subject, body }),
    });
    if (res.ok) {
      toast({ title: 'Message sent', variant: 'success' });
      setComposeOpen(false);
      setSubject('');
      setBody('');
      load();
    }
  };

  const sendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeId || !reply.trim()) return;
    const res = await fetch('/api/v1/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'reply', threadId: activeId, body: reply }),
    });
    if (res.ok) {
      setReply('');
      load();
    }
  };

  if (error) return <ErrorState description={error} onRetry={load} />;
  if (!threads) return <PageSkeleton />;

  const activeThread = threads.find((t) => t.id === activeId) ?? null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Messages"
        description="Direct messaging with instructors and peers inside your institution."
        actions={
          <Button size="sm" onClick={() => setComposeOpen(true)} disabled={directory.length === 0}>
            <Plus className="h-4 w-4" />
            New Message
          </Button>
        }
      />

      {threads.length === 0 ? (
        <EmptyState icon={<Mail className="h-5 w-5" />} title="No message threads" description="Start a conversation with an instructor or classmate." />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
          <Card className="h-fit">
            <CardHeader>
              <CardTitle>Conversations</CardTitle>
            </CardHeader>
            <CardContent className="p-2 space-y-1">
              {threads.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveId(t.id)}
                  className={`w-full rounded-[var(--acedra-radius-sm)] px-3 py-2 text-left text-xs cursor-pointer ${
                    t.id === activeId
                      ? 'bg-[var(--acedra-primary-interactive)]/10 text-[var(--acedra-primary-interactive)] font-medium'
                      : 'hover:bg-[var(--acedra-surface-subtle)]'
                  }`}
                >
                  <p className="truncate font-medium">{t.subject}</p>
                  <p className="truncate text-[11px] text-[var(--acedra-text-muted)]">
                    {t.participants.map((p) => p.displayName).join(', ')}
                  </p>
                </button>
              ))}
            </CardContent>
          </Card>

          {activeThread ? (
            <Card>
              <CardHeader>
                <CardTitle>{activeThread.subject}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2.5 max-h-[380px] overflow-y-auto">
                  {activeThread.messages.map((m) => (
                    <div key={m.id} className="rounded-[var(--acedra-radius-sm)] border border-[var(--acedra-border)] p-3 text-xs">
                      <div className="flex justify-between text-[var(--acedra-text-secondary)]">
                        <span className="font-semibold text-[var(--acedra-text-primary)]">{m.senderName}</span>
                        <span>{new Date(m.createdAt).toLocaleString()}</span>
                      </div>
                      <p className="mt-1 whitespace-pre-wrap">{m.body}</p>
                    </div>
                  ))}
                </div>
                <form onSubmit={sendReply} className="flex gap-2">
                  <Input value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Type a reply..." />
                  <Button type="submit" size="sm">
                    <Send className="h-3.5 w-3.5" /> Send
                  </Button>
                </form>
              </CardContent>
            </Card>
          ) : null}
        </div>
      )}

      <Dialog open={composeOpen} onOpenChange={setComposeOpen}>
        <DialogContent title="Compose Direct Message">
          <form onSubmit={sendNew} className="space-y-4">
            <FormField label="Recipient">
              <Select
                value={recipientId}
                onChange={(e) => setRecipientId(e.target.value)}
                options={directory.map((u) => ({ value: u.id, label: `${u.displayName} (${u.email})` }))}
              />
            </FormField>
            <FormField label="Subject" required>
              <Input value={subject} onChange={(e) => setSubject(e.target.value)} required />
            </FormField>
            <FormField label="Message" required>
              <Textarea rows={4} value={body} onChange={(e) => setBody(e.target.value)} required />
            </FormField>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setComposeOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">Send Message</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
