'use client';

import * as React from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { PublicShell } from '@/components/layout/PublicShell';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { FormField } from '@/components/ui/FormField';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';

function ResetPasswordInner() {
  const router = useRouter();
  const params = useSearchParams();
  const token = params.get('token') ?? '';
  const [newPassword, setNewPassword] = React.useState('');
  const [error, setError] = React.useState('');
  const [loading, setLoading] = React.useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    const res = await fetch('/api/v1/auth/reset-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, newPassword }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error ?? 'Reset failed');
      setLoading(false);
      return;
    }
    router.push('/login');
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Set New Password</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-4">
          {error ? (
            <div className="rounded-[var(--acedra-radius-sm)] border border-[var(--acedra-error-border)] bg-[var(--acedra-error-bg)] px-3 py-2 text-xs text-[var(--acedra-error)]">
              {error}
            </div>
          ) : null}
          <FormField label="New password" htmlFor="rp-pass" required hint="Minimum 8 characters">
            <Input
              id="rp-pass"
              type="password"
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
            />
          </FormField>
          <Button type="submit" loading={loading} className="w-full" disabled={!token}>
            Update Password
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

export default function ResetPasswordPage() {
  return (
    <PublicShell>
      <div className="mx-auto max-w-md px-4 py-14 sm:px-6">
        <React.Suspense fallback={<div className="text-xs text-[var(--acedra-text-secondary)]">Loading...</div>}>
          <ResetPasswordInner />
        </React.Suspense>
      </div>
    </PublicShell>
  );
}
