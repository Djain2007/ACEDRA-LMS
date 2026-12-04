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

export default function LoginPage() {
  const router = useRouter();
  const { branding } = useTheme();
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [totpCode, setTotpCode] = React.useState('');
  const [mfaRequired, setMfaRequired] = React.useState(false);
  const [error, setError] = React.useState('');
  const [loading, setLoading] = React.useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          password,
          ...(mfaRequired ? { totpCode } : {}),
        }),
      });
      const data = await res.json();
      if (res.status === 202 && data.mfaRequired) {
        setMfaRequired(true);
        setLoading(false);
        return;
      }
      if (!res.ok) {
        setError(data.error ?? 'Sign in failed');
        setLoading(false);
        return;
      }

      // Fetch available portals to route cleanly
      const meRes = await fetch('/api/v1/auth/me');
      const meData = await meRes.json();
      const portals: string[] = meData.user?.availablePortals ?? ['learn'];
      const target = portals.includes('admin')
        ? '/admin'
        : portals.includes('teach')
          ? '/teach'
          : portals.includes('platform')
            ? '/platform'
            : '/learn';

      router.push(target);
      router.refresh();
    } catch {
      setError('Network error while signing in');
      setLoading(false);
    }
  };

  return (
    <PublicShell>
      <div className="mx-auto flex max-w-md flex-col justify-center px-4 py-14 sm:px-6">
        <Card>
          <CardHeader>
            <div>
              <CardTitle className="text-base">
                {branding.loginTitle || `Sign in to ${branding.institutionName}`}
              </CardTitle>
              <p className="mt-1 text-xs text-[var(--acedra-text-secondary)]">
                {branding.loginSubtitle || 'Enter your credentials to access your learning or administration workspace.'}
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

              <FormField label="Email address" htmlFor="login-email" required>
                <Input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </FormField>

              <FormField label="Password" htmlFor="login-password" required>
                <Input
                  id="login-password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </FormField>

              {mfaRequired ? (
                <FormField label="Authenticator code (6 digits)" htmlFor="login-totp" required>
                  <Input
                    id="login-totp"
                    inputMode="numeric"
                    maxLength={6}
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value)}
                    placeholder="123456"
                    required
                  />
                </FormField>
              ) : null}

              <div className="flex items-center justify-between text-xs">
                <Link href="/forgot-password" className="text-[var(--acedra-primary-interactive)] hover:underline">
                  Forgot password?
                </Link>
                <Link href="/register" className="text-[var(--acedra-primary-interactive)] hover:underline">
                  Create account
                </Link>
              </div>

              <Button type="submit" loading={loading} className="w-full">
                {mfaRequired ? 'Verify & Sign In' : 'Sign In'}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </PublicShell>
  );
}
