'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { PublicShell } from '@/components/layout/PublicShell';
import { useTheme } from '@/components/providers/ThemeProvider';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { FormField } from '@/components/ui/FormField';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';

export default function RegisterPage() {
  const router = useRouter();
  const { branding } = useTheme();
  const [displayName, setDisplayName] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [error, setError] = React.useState('');
  const [loading, setLoading] = React.useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/v1/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ displayName, email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'Registration failed');
        setLoading(false);
        return;
      }
      router.push('/learn');
      router.refresh();
    } catch {
      setError('Network error while creating account');
      setLoading(false);
    }
  };

  return (
    <PublicShell>
      <div className="mx-auto max-w-md px-4 py-14 sm:px-6">
        <Card>
          <CardHeader>
            <div>
              <CardTitle className="text-base">Create your {branding.institutionName} account</CardTitle>
              <p className="mt-1 text-xs text-[var(--acedra-text-secondary)]">
                Register as a learner to access enrolled courses and public catalog offerings.
              </p>
            </div>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              {error ? (
                <div
                  role="alert"
                  className="rounded-[var(--acedra-radius-sm)] border border-[var(--acedra-error-border)] bg-[var(--acedra-error-bg)] px-3 py-2 text-xs text-[var(--acedra-error)]"
                >
                  {error}
                </div>
              ) : null}

              <FormField label="Full name" htmlFor="reg-name" required>
                <Input
                  id="reg-name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  required
                />
              </FormField>
              <FormField label="Email address" htmlFor="reg-email" required>
                <Input
                  id="reg-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </FormField>
              <FormField label="Password" htmlFor="reg-pass" required hint="Minimum 8 characters">
                <Input
                  id="reg-pass"
                  type="password"
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </FormField>

              <Button type="submit" loading={loading} className="w-full">
                Create Account
              </Button>
              <p className="text-center text-xs text-[var(--acedra-text-secondary)]">
                Already have an account?{' '}
                <Link href="/login" className="text-[var(--acedra-primary-interactive)] hover:underline">
                  Sign in
                </Link>
              </p>
            </form>
          </CardContent>
        </Card>
      </div>
    </PublicShell>
  );
}
