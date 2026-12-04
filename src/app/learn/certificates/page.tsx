'use client';

import * as React from 'react';
import Link from 'next/link';
import { Award, Check, Copy, Download, ExternalLink, FileText } from 'lucide-react';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, EmptyState, ErrorState, PageHeader, PageSkeleton } from '@/components/ui';
import { useToast } from '@/components/providers/ToastProvider';

interface StudentCert {
  id: string;
  courseTitle: string;
  verificationCode: string;
  certificateNumber: string | null;
  status: string;
  expiresAt: string | null;
  issuedAt: string;
}

interface AwardedBadgeRow {
  id: string;
  badge: { name: string; description: string };
  openBadgeJson: unknown;
  awardedAt: string;
}

export default function StudentCertificatesPage() {
  const { toast } = useToast();
  const [certs, setCerts] = React.useState<StudentCert[] | null>(null);
  const [awardedBadges, setAwardedBadges] = React.useState<AwardedBadgeRow[]>([]);
  const [copiedCode, setCopiedCode] = React.useState<string | null>(null);
  const [error, setError] = React.useState('');

  React.useEffect(() => {
    fetch('/api/v1/certificates')
      .then((r) => r.json())
      .then((d) => {
        setCerts(d.issued ?? d.certificates ?? []);
        setAwardedBadges(d.awardedBadges ?? []);
      })
      .catch(() => setError('Failed to load certificates'));
  }, []);

  const copyVerifyLink = (code: string) => {
    const url = `${window.location.origin}/verify/${code}`;
    navigator.clipboard?.writeText(url);
    setCopiedCode(code);
    toast({ title: 'Verification link copied', variant: 'success' });
    setTimeout(() => setCopiedCode(null), 2000);
  };

  const downloadBadges = () => {
    const payload = awardedBadges.map((b) => b.openBadgeJson);
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/ld+json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'acedra-open-badges-3.0.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  if (error) return <ErrorState description={error} />;
  if (!certs) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Certificate Wallet & Badges"
        description="Download official verification PDF credentials, share public proof links, and export Open Badges 3.0 assertions."
        actions={
          awardedBadges.length > 0 ? (
            <Button variant="outline" size="sm" onClick={downloadBadges}>
              <Download className="h-4 w-4" /> Export Open Badges JSON-LD
            </Button>
          ) : null
        }
      />

      {certs.length === 0 ? (
        <EmptyState
          icon={<Award className="h-5 w-5" />}
          title="No certificates earned yet"
          description="Complete certificate-eligible courses to receive verified completion credentials."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {certs.map((c) => (
            <Card key={c.id}>
              <CardHeader>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <CardTitle>{c.courseTitle}</CardTitle>
                    {c.certificateNumber ? (
                      <p className="mt-0.5 font-mono text-[11px] text-[var(--acedra-text-muted)]">
                        #{c.certificateNumber}
                      </p>
                    ) : null}
                  </div>
                  <Badge variant={c.status === 'active' ? 'success' : 'error'}>{c.status}</Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <p className="text-[var(--acedra-text-secondary)]">
                  Issued: {new Date(c.issuedAt).toLocaleDateString()} · Code: <code className="font-mono">{c.verificationCode}</code>
                  {c.expiresAt ? ` · Expires ${new Date(c.expiresAt).toLocaleDateString()}` : ''}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <a href={`/api/v1/certificates/${c.id}/pdf`} target="_blank" rel="noreferrer">
                    <Button size="sm">
                      <FileText className="mr-1 h-3.5 w-3.5" />
                      Download PDF
                    </Button>
                  </a>
                  <Button size="sm" variant="secondary" onClick={() => copyVerifyLink(c.verificationCode)}>
                    {copiedCode === c.verificationCode ? (
                      <Check className="mr-1 h-3.5 w-3.5" />
                    ) : (
                      <Copy className="mr-1 h-3.5 w-3.5" />
                    )}
                    Copy Link
                  </Button>
                  <Link href={`/verify/${c.verificationCode}`}>
                    <Button size="sm" variant="ghost">
                      <ExternalLink className="mr-1 h-3.5 w-3.5" />
                      Verify
                    </Button>
                  </Link>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {awardedBadges.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Earned Achievement Badges</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2">
            {awardedBadges.map((b) => (
              <div key={b.id} className="rounded-[var(--acedra-radius-md)] border border-[var(--acedra-border)] p-3 text-xs">
                <p className="font-semibold text-[var(--acedra-text-primary)]">{b.badge.name}</p>
                <p className="mt-1 text-[var(--acedra-text-secondary)]">{b.badge.description}</p>
                <p className="mt-1 text-[11px] text-[var(--acedra-text-muted)]">
                  Awarded {new Date(b.awardedAt).toLocaleDateString()}
                </p>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
