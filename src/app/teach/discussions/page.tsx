'use client';

import * as React from 'react';
import { Lock, Megaphone, Pin, Unlock } from 'lucide-react';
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
  Textarea,
} from '@/components/ui';
import { useToast } from '@/components/providers/ToastProvider';

interface DiscussionRow {
  id: string;
  title: string;
  body: string;
  authorName: string;
  isPinned: boolean;
  isLocked: boolean;
}

export default function TeachDiscussionsPage() {
  const { toast } = useToast();
  const [threads, setThreads] = React.useState<DiscussionRow[] | null>(null);
  const [annOpen, setAnnOpen] = React.useState(false);
  const [annTitle, setAnnTitle] = React.useState('');
  const [annBody, setAnnBody] = React.useState('');
  const [error, setError] = React.useState('');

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

  const toggleMod = async (id: string, patch: { isPinned?: boolean; isLocked?: boolean }) => {
    const res = await fetch('/api/v1/discussions', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ discussionId: id, ...patch }),
    });
    if (res.ok) load();
  };

  const publishAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/v1/announcements', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: annTitle, body: annBody }),
    });
    if (res.ok) {
      toast({ title: 'Announcement published', variant: 'success' });
      setAnnOpen(false);
      setAnnTitle('');
      setAnnBody('');
    }
  };

  if (error) return <ErrorState description={error} onRetry={load} />;
  if (!threads) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Discussions & Announcements"
        description="Moderate class discussion boards and publish course announcements."
        actions={
          <Button size="sm" onClick={() => setAnnOpen(true)}>
            <Megaphone className="h-4 w-4" />
            New Announcement
          </Button>
        }
      />

      <div className="space-y-3">
        {threads.map((t) => (
          <Card key={t.id}>
            <CardHeader>
              <div>
                <CardTitle className="text-sm">{t.title}</CardTitle>
                <p className="text-xs text-[var(--acedra-text-secondary)]">By {t.authorName}</p>
              </div>
              <div className="flex items-center gap-2">
                {t.isPinned ? <Badge variant="primary">Pinned</Badge> : null}
                {t.isLocked ? <Badge variant="warning">Locked</Badge> : null}
                <Button size="sm" variant="outline" onClick={() => toggleMod(t.id, { isPinned: !t.isPinned })}>
                  <Pin className="h-3.5 w-3.5" /> {t.isPinned ? 'Unpin' : 'Pin'}
                </Button>
                <Button size="sm" variant="outline" onClick={() => toggleMod(t.id, { isLocked: !t.isLocked })}>
                  {t.isLocked ? <Unlock className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
                  {t.isLocked ? 'Unlock' : 'Lock'}
                </Button>
              </div>
            </CardHeader>
            <CardContent className="text-xs text-[var(--acedra-text-secondary)]">{t.body}</CardContent>
          </Card>
        ))}
      </div>

      <Dialog open={annOpen} onOpenChange={setAnnOpen}>
        <DialogContent title="Publish Announcement">
          <form onSubmit={publishAnnouncement} className="space-y-4">
            <FormField label="Headline" required>
              <Input value={annTitle} onChange={(e) => setAnnTitle(e.target.value)} required />
            </FormField>
            <FormField label="Message" required>
              <Textarea rows={4} value={annBody} onChange={(e) => setAnnBody(e.target.value)} required />
            </FormField>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setAnnOpen(false)}>Cancel</Button>
              <Button type="submit">Publish</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
