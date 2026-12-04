'use client';

import * as React from 'react';
import { useParams, useRouter } from 'next/navigation';
import { AlertTriangle, CheckCircle2, Search, XCircle } from 'lucide-react';
import { PublicShell } from '@/components/layout/PublicShell';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input } from '@/components/ui';

interface VerificationResult {
  valid: boolean;
  status?: string;
  verificationCode?: string;
  certificateNumber?: string | null;
  recipientName?: string;
  courseTitle?: string;
  institutionName?: string;
  issuedAt?: string;
  expiresAt?: string | null;
  revokedAt?: string;
  revokedReason?: string;
  error?: string;
}

export default function PublicVerifyCertificatePage() {
  const { code } = useParams<{ code: string }>();
  const router = useRouter();
  const [lookupCode, setLookupCode] = React.useState(code === 'lookup' ? '' : code);
  const [result, setResult] = React.useState<VerificationResult | null>(null);
  const [loading, setLoading] = React.useState(false);

  const verify = React.useCallback(async (targetCode: string) => {
    if (!targetCode || targetCode === 'lookup') return;
    setLoading(true);
    try {
      const res = await fetch(`/api/v1/certificates/verify/${encodeURIComponent(targetCode)}`);
      const d = await res.json();
      setResult(d);
    } catch {
      setResult({ valid: false, error: 'Unable to contact verification service' });
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    if (code && code !== 'lookup') {
      verify(code);
    }
  }, [code, verify]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!lookupCode.trim()) return;
    router.push(`/verify/${encodeURIComponent(lookupCode.trim())}`);
  };

  return (
    <PublicShell>
      <div className="mx-auto max-w-2xl space-y-6 px-4 py-12 sm:px-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--acedra-text-primary)]">
            Certificate Verification
          </h1>
          <p className="mt-1 text-sm text-[var(--acedra-text-secondary)]">
            Verify the authenticity, issuer, and active status of an Acedra-issued certificate using its unique verification ID.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="flex gap-2">
          <Input
            value={lookupCode}
            onChange={(e) => setLookupCode(e.target.value)}
            placeholder="Enter certificate ID (e.g. ACD-1A2B3C4D)"
          />
          <Button type="submit" loading={loading}>
            <Search className="mr-1 h-4 w-4" />
            Verify
          </Button>
        </form>

        {result ? (
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {result.valid ? (
                    <CheckCircle2 className="h-5 w-5 text-[var(--acedra-success)]" />
                  ) : result.status === 'expired' ? (
                    <AlertTriangle className="h-5 w-5 text-[var(--acedra-warning)]" />
                  ) : (
                    <XCircle className="h-5 w-5 text-[var(--acedra-danger)]" />
                  )}
                  <CardTitle>
                    {result.valid
                      ? 'Verified Credential'
                      : result.status === 'revoked'
                        ? 'Credential Revoked'
                        : result.status === 'expired'
                          ? 'Credential Expired'
                          : 'Credential Not Found'}
                  </CardTitle>
                </div>
                <Badge
                  variant={
                    result.valid
                      ? 'success'
                      : result.status === 'expired'
                        ? 'warning'
                        : 'error'
                  }
                >
                  {result.status ?? 'not_found'}
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {result.recipientName ? (
                <>
                  <p>
                    <span className="text-[var(--acedra-text-secondary)]">Recipient:</span>{' '}
                    <span className="font-semibold text-[var(--acedra-text-primary)]">{result.recipientName}</span>
                  </p>
                  <p>
                    <span className="text-[var(--acedra-text-secondary)]">Course:</span>{' '}
                    <span className="font-semibold text-[var(--acedra-text-primary)]">{result.courseTitle}</span>
                  </p>
                  <p>
                    <span className="text-[var(--acedra-text-secondary)]">Issuing Institution:</span>{' '}
                    <span className="font-semibold text-[var(--acedra-text-primary)]">{result.institutionName}</span>
                  </p>
                  <p>
                    <span className="text-[var(--acedra-text-secondary)]">Verification ID:</span>{' '}
                    <code className="font-mono">{result.verificationCode}</code>
                    {result.certificateNumber ? ` (#${result.certificateNumber})` : ''}
                  </p>
                  {result.issuedAt ? (
                    <p>
                      <span className="text-[var(--acedra-text-secondary)]">Issued On:</span>{' '}
                      {new Date(result.issuedAt).toLocaleDateString()}
                    </p>
                  ) : null}
                  {result.expiresAt ? (
                    <p>
                      <span className="text-[var(--acedra-text-secondary)]">Expires On:</span>{' '}
                      {new Date(result.expiresAt).toLocaleDateString()}
                    </p>
                  ) : null}
                  {result.revokedReason ? (
                    <p className="text-[var(--acedra-danger)]">Revocation Reason: {result.revokedReason}</p>
                  ) : null}
                </>
              ) : (
                <p className="text-[var(--acedra-text-secondary)]">
                  {result.error ?? 'No matching certificate record exists for this verification code.'}
                </p>
              )}
            </CardContent>
          </Card>
        ) : null}
      </div>
    </PublicShell>
  );
}
