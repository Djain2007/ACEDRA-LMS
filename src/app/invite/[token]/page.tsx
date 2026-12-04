'use client';

import * as React from 'react';
import { useParams, useRouter } from 'next/navigation';
import { PublicShell } from '@/components/layout/PublicShell';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { FormField } from '@/components/ui/FormField';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';

export default function AcceptInvitePage() {
  const { token } = useParams<{ token: string }>();
  const router = useRouter();
  const [info, setInfo] = React.useState<{ email: string; institutionName: string; roleName: string } | null>(null);
  const [error, setError] = React.useState('');
  const [displayName, setDisplayName] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [loading, setLoading] = React.useState(false);

  React.useEffect(() => {
    fetch(`/api/v1/invitations/${token}`)
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) setError(d.error ?? 'Invitation not found');
        else setInfo(d.invitation);
      })
      .catch(() => setError('Unable to load invitation'));
  }, [token]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    const res = await fetch(`/api/v1/invitations/${token}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName, password }),
    });
    const d = await res.json();
    if (!res.ok) {
      setError(d.error ?? 'Failed to accept invitation');
      setLoading(false);
      return;
    }
    router.push('/learn');
    router.refresh();
  };

  return (
    <PublicShell>
      <div className="mx-auto max-w-md px-4 py-14 sm:px-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Accept Invitation</CardTitle>
          </CardHeader>
          <CardContent>
            {error ? (
              <p className="text-xs text-[var(--acedra-error)]">{error}</p>
            ) : !info ? (
              <p className="text-xs text-[var(--acedra-text-secondary)]">Verifying invitation...</p>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                <p className="text-xs text-[var(--acedra-text-secondary)]">
                  Joining <strong className="text-[var(--acedra-text-primary)]">{info.institutionName}</strong> as{' '}
                  <strong className="text-[var(--acedra-text-primary)]">{info.roleName}</strong> ({info.email}).
                </p>
                <FormField label="Full name" htmlFor="inv-name" required>
                  <Input id="inv-name" value={displayName} onChange={(e) => setDisplayName(e.target.value)} required />
                </FormField>
                <FormField label="Choose password" htmlFor="inv-pass" required hint="Minimum 8 characters">
                  <Input
                    id="inv-pass"
                    type="password"
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                </FormField>
                <Button type="submit" loading={loading} className="w-full">
                  Activate Account
                </Button>
              </form>
            )}
          </CardContent>
        </Card>
      </div>
    </PublicShell>
  );
}
