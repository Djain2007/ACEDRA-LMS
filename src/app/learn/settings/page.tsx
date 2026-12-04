'use client';

import * as React from 'react';
import { Card, CardContent, CardHeader, CardTitle, ErrorState, PageHeader, PageSkeleton, Switch } from '@/components/ui';
import { useTheme } from '@/components/providers/ThemeProvider';
import { useToast } from '@/components/providers/ToastProvider';

export default function StudentSettingsPage() {
  const { theme, setTheme } = useTheme();
  const { toast } = useToast();
  const [prefs, setPrefs] = React.useState<{ emailEnabled: boolean; inAppEnabled: boolean } | null>(null);
  const [error, setError] = React.useState('');

  React.useEffect(() => {
    fetch('/api/v1/notifications')
      .then((r) => r.json())
      .then((d) => setPrefs(d.preferences ?? { emailEnabled: true, inAppEnabled: true }))
      .catch(() => setError('Failed to load settings'));
  }, []);

  const updatePrefs = async (next: { emailEnabled: boolean; inAppEnabled: boolean }) => {
    setPrefs(next);
    const res = await fetch('/api/v1/notifications', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(next),
    });
    if (res.ok) toast({ title: 'Notification preferences saved', variant: 'success' });
  };

  if (error) return <ErrorState description={error} />;
  if (!prefs) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <PageHeader title="Account Settings" description="Customize your appearance and notification preferences." />

      <Card>
        <CardHeader>
          <CardTitle>Appearance</CardTitle>
        </CardHeader>
        <CardContent className="flex items-center justify-between text-xs">
          <div>
            <p className="font-semibold">Dark Mode</p>
            <p className="text-[var(--acedra-text-secondary)]">Toggle between light and dark workspace themes.</p>
          </div>
          <Switch aria-label="Toggle dark mode" checked={theme === 'dark'} onCheckedChange={(c) => setTheme(c ? 'dark' : 'light')} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Notification Preferences</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-xs">
          <div className="flex items-center justify-between">
            <div>
              <p className="font-semibold">In-App Notifications</p>
              <p className="text-[var(--acedra-text-secondary)]">Show real-time alerts inside the Acedra notification center.</p>
            </div>
            <Switch
              aria-label="Enable in-app notifications"
              checked={prefs.inAppEnabled}
              onCheckedChange={(v) => updatePrefs({ ...prefs, inAppEnabled: v })}
            />
          </div>
          <div className="flex items-center justify-between">
            <div>
              <p className="font-semibold">Email Notifications</p>
              <p className="text-[var(--acedra-text-secondary)]">Receive email alerts for grades, deadlines, and announcements.</p>
            </div>
            <Switch
              aria-label="Enable email notifications"
              checked={prefs.emailEnabled}
              onCheckedChange={(v) => updatePrefs({ ...prefs, emailEnabled: v })}
            />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
