'use client';

import * as React from 'react';
import { Award, Shield } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  ErrorState,
  FormField,
  Input,
  PageHeader,
  PageSkeleton,
  Textarea,
} from '@/components/ui';
import { useToast } from '@/components/providers/ToastProvider';

export default function StudentProfilePage() {
  const { toast } = useToast();
  const [data, setData] = React.useState<{
    user: { id: string; email: string; displayName: string };
    profile: { phone: string | null; bio: string | null; timezone: string | null } | null;
    certificates: Array<{ id: string; courseTitle: string; verificationCode: string }>;
    badges: Array<{ id: string; name: string; description: string }>;
    customFields: Array<{ id: string; label: string; value: string }>;
  } | null>(null);
  const [displayName, setDisplayName] = React.useState('');
  const [phone, setPhone] = React.useState('');
  const [bio, setBio] = React.useState('');
  const [mfaEnabled, setMfaEnabled] = React.useState(false);
  const [mfaSecret, setMfaSecret] = React.useState('');
  const [mfaCode, setMfaCode] = React.useState('');
  const [error, setError] = React.useState('');

  const load = React.useCallback(async () => {
    try {
      const [pRes, mRes] = await Promise.all([fetch('/api/v1/profile'), fetch('/api/v1/auth/mfa')]);
      const [pD, mD] = await Promise.all([pRes.json(), mRes.json()]);
      if (!pRes.ok) {
        setError(pD.error ?? 'Failed to load profile');
        return;
      }
      setData(pD);
      setDisplayName(pD.user?.displayName ?? '');
      setPhone(pD.profile?.phone ?? '');
      setBio(pD.profile?.bio ?? '');
      setMfaEnabled(Boolean(mD.enabled));
    } catch {
      setError('Failed to fetch profile');
    }
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/v1/profile', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName, phone, bio }),
    });
    if (res.ok) {
      toast({ title: 'Profile updated', variant: 'success' });
      load();
    }
  };

  const startMfa = async () => {
    const res = await fetch('/api/v1/auth/mfa', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'enroll' }),
    });
    const d = await res.json();
    if (res.ok) setMfaSecret(d.secret);
  };

  const confirmMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/v1/auth/mfa', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: mfaEnabled ? 'disable' : 'verify', code: mfaCode }),
    });
    const d = await res.json();
    if (!res.ok) {
      toast({ title: 'Verification failed', description: d.error, variant: 'error' });
      return;
    }
    setMfaEnabled(d.enabled);
    setMfaSecret('');
    setMfaCode('');
    toast({ title: d.enabled ? 'MFA enabled' : 'MFA disabled', variant: 'success' });
  };

  if (error) return <ErrorState description={error} onRetry={load} />;
  if (!data) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <PageHeader title="Profile & Credentials" description="Manage your personal information, MFA security, certificates, and achievements." />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Personal Information</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={saveProfile} className="space-y-4">
              <FormField label="Email">
                <Input value={data.user.email} disabled />
              </FormField>
              <FormField label="Display name" required>
                <Input value={displayName} onChange={(e) => setDisplayName(e.target.value)} required />
              </FormField>
              <FormField label="Phone">
                <Input value={phone} onChange={(e) => setPhone(e.target.value)} />
              </FormField>
              <FormField label="Bio">
                <Textarea rows={3} value={bio} onChange={(e) => setBio(e.target.value)} />
              </FormField>
              <Button type="submit" size="sm">Save Profile</Button>
            </form>
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Shield className="h-4 w-4 text-[var(--acedra-primary-interactive)]" />
                Two-Factor Authentication (TOTP)
              </CardTitle>
              <Badge variant={mfaEnabled ? 'success' : 'neutral'}>{mfaEnabled ? 'Enabled' : 'Disabled'}</Badge>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              {!mfaEnabled && !mfaSecret ? (
                <Button size="sm" variant="outline" onClick={startMfa}>
                  Set Up Authenticator App
                </Button>
              ) : null}
              {mfaSecret ? (
                <div className="rounded bg-[var(--acedra-surface-subtle)] p-3 space-y-1">
                  <p className="font-medium">Add this secret key to your authenticator app:</p>
                  <code className="break-all text-[var(--acedra-primary-interactive)]">{mfaSecret}</code>
                </div>
              ) : null}
              {(mfaSecret || mfaEnabled) ? (
                <form onSubmit={confirmMfa} className="flex items-end gap-2">
                  <FormField label={mfaEnabled ? 'Code to disable MFA' : 'Enter 6-digit code to activate'}>
                    <Input value={mfaCode} onChange={(e) => setMfaCode(e.target.value)} maxLength={6} placeholder="123456" required />
                  </FormField>
                  <Button type="submit" size="sm" variant={mfaEnabled ? 'danger' : 'primary'}>
                    {mfaEnabled ? 'Disable' : 'Verify & Enable'}
                  </Button>
                </form>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Award className="h-4 w-4 text-[var(--acedra-primary-interactive)]" />
                Earned Achievements ({data.certificates.length + data.badges.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {data.certificates.map((c) => (
                <div key={c.id} className="flex items-center justify-between border-b border-[var(--acedra-border)] pb-2">
                  <span className="font-medium">{c.courseTitle}</span>
                  <Badge variant="success">{c.verificationCode}</Badge>
                </div>
              ))}
              {data.badges.map((b) => (
                <div key={b.id} className="flex items-center justify-between">
                  <span>{b.name}</span>
                  <Badge variant="primary">Badge</Badge>
                </div>
              ))}
              {data.certificates.length === 0 && data.badges.length === 0 ? (
                <p className="text-[var(--acedra-text-secondary)]">Complete courses to earn certificates and badges.</p>
              ) : null}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
