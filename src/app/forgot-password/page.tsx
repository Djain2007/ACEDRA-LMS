'use client';

import * as React from 'react';
import Link from 'next/link';
import { PublicShell } from '@/components/layout/PublicShell';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { FormField } from '@/components/ui/FormField';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';

export default function ForgotPasswordPage() {
  const [email, setEmail] = React.useState('');
  const [sent, setSent] = React.useState(false);
  const [loading, setLoading] = React.useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    await fetch('/api/v1/auth/forgot-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });
    setLoading(false);
    setSent(true);
  };

  return (
    <PublicShell>
      <div className="mx-auto max-w-md px-4 py-14 sm:px-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Password Recovery</CardTitle>
          </CardHeader>
          <CardContent>
            {sent ? (
              <div className="space-y-4">
                <p className="text-xs text-[var(--acedra-text-secondary)]">
                  If an account exists for <strong className="text-[var(--acedra-text-primary)]">{email}</strong>, a password reset link has been dispatched.
                </p>
                <Link href="/login" className="text-xs font-medium text-[var(--acedra-primary-interactive)] hover:underline">
                  Return to sign in
                </Link>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                <FormField label="Account email" htmlFor="fp-email" required>
                  <Input
                    id="fp-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </FormField>
                <Button type="submit" loading={loading} className="w-full">
                  Send Reset Instructions
                </Button>
              </form>
            )}
          </CardContent>
        </Card>
      </div>
    </PublicShell>
  );
}
