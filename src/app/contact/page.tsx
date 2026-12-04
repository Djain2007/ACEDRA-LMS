'use client';

import * as React from 'react';
import { Mail, Globe } from 'lucide-react';
import { PublicShell } from '@/components/layout/PublicShell';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { FormField } from '@/components/ui/FormField';
import { Input } from '@/components/ui/Input';
import { Textarea } from '@/components/ui/Textarea';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/providers/ToastProvider';

interface ContactMeta {
  institutionName: string;
  officialEmail: string | null;
  contactInfo: string | null;
  websiteUrl: string | null;
}

export default function ContactPage() {
  const { toast } = useToast();
  const [meta, setMeta] = React.useState<ContactMeta | null>(null);
  const [name, setName] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [subject, setSubject] = React.useState('');
  const [message, setMessage] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState('');
  const [submitted, setSubmitted] = React.useState(false);

  React.useEffect(() => {
    fetch('/api/v1/contact')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) setMeta(d);
      })
      .catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!name.trim() || !email.trim() || !message.trim()) return;
    setSubmitting(true);
    try {
      const res = await fetch('/api/v1/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          subject: subject.trim() || undefined,
          message: message.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? 'Failed to submit inquiry.');
        setSubmitting(false);
        return;
      }
      setSubmitted(true);
      setSubmitting(false);
      toast({
        title: 'Inquiry sent',
        description: data.message ?? 'Your message has been delivered to the administration team.',
        variant: 'success',
      });
    } catch {
      setError('Network error while submitting your inquiry.');
      setSubmitting(false);
    }
  };

  return (
    <PublicShell>
      <div className="mx-auto max-w-2xl px-4 py-12 sm:px-6 space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--acedra-text-primary)]">
            Contact {meta?.institutionName || 'Administration'}
          </h1>
          <p className="mt-1 text-sm text-[var(--acedra-text-secondary)]">
            Reach out to the organization or platform administration team.
          </p>
        </div>

        {(meta?.officialEmail || meta?.websiteUrl || meta?.contactInfo) ? (
          <Card>
            <CardContent className="flex flex-wrap gap-5 py-4 text-xs text-[var(--acedra-text-secondary)]">
              {meta.officialEmail ? (
                <div className="flex items-center gap-2">
                  <Mail className="h-4 w-4 text-[var(--acedra-primary-interactive)]" />
                  <a href={`mailto:${meta.officialEmail}`} className="hover:underline text-[var(--acedra-text-primary)]">
                    {meta.officialEmail}
                  </a>
                </div>
              ) : null}
              {meta.websiteUrl ? (
                <div className="flex items-center gap-2">
                  <Globe className="h-4 w-4 text-[var(--acedra-primary-interactive)]" />
                  <a href={meta.websiteUrl} target="_blank" rel="noreferrer" className="hover:underline text-[var(--acedra-text-primary)]">
                    {meta.websiteUrl}
                  </a>
                </div>
              ) : null}
              {meta.contactInfo ? <p className="w-full text-[var(--acedra-text-secondary)]">{meta.contactInfo}</p> : null}
            </CardContent>
          </Card>
        ) : null}

        <Card>
          <CardHeader>
            <CardTitle>Send a message</CardTitle>
          </CardHeader>
          <CardContent>
            {submitted ? (
              <div className="rounded-[var(--acedra-radius-sm)] border border-[var(--acedra-success-border)] bg-[var(--acedra-success-bg)] p-4 text-xs text-[var(--acedra-success)]">
                Thank you, {name}. Your inquiry has been received and logged for the administration team.
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                {error ? (
                  <div
                    role="alert"
                    className="rounded-[var(--acedra-radius-sm)] border border-[var(--acedra-error-border)] bg-[var(--acedra-error-bg)] px-3 py-2 text-xs text-[var(--acedra-error)]"
                  >
                    {error}
                  </div>
                ) : null}
                <FormField label="Full name" htmlFor="contact-name" required>
                  <Input id="contact-name" value={name} onChange={(e) => setName(e.target.value)} required />
                </FormField>
                <FormField label="Email address" htmlFor="contact-email" required>
                  <Input id="contact-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
                </FormField>
                <FormField label="Subject" htmlFor="contact-subject">
                  <Input id="contact-subject" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Admissions, support, or general question" />
                </FormField>
                <FormField label="Message" htmlFor="contact-message" required>
                  <Textarea id="contact-message" value={message} onChange={(e) => setMessage(e.target.value)} minLength={10} required />
                </FormField>
                <Button type="submit" loading={submitting}>Submit inquiry</Button>
              </form>
            )}
          </CardContent>
        </Card>
      </div>
    </PublicShell>
  );
}
