'use client';

import * as React from 'react';
import { Lock, ShieldCheck } from 'lucide-react';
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
  Switch,
} from '@/components/ui';
import { useToast } from '@/components/providers/ToastProvider';

interface SettingItem {
  key: string;
  category: string;
  label: string;
  description: string;
  valueType: string;
  value: unknown;
  source: string;
  lockedByParent: boolean;
}

interface SecurityAssessment {
  assessedAt: string;
  metrics: {
    totalUsers: number;
    mfaEnabledUsers: number;
    mfaPercent: number;
    activeSessions: number;
    auditEventsLast24h: number;
    pendingPluginReviews: number;
    sessionTtlHours: number;
    dbDriver: string;
  };
  checks: Array<{
    key: string;
    label: string;
    status: 'pass' | 'warn';
    evidence: string;
  }>;
}

export default function AdminSecurityPage() {
  const { toast } = useToast();
  const [settings, setSettings] = React.useState<SettingItem[] | null>(null);
  const [assessment, setAssessment] = React.useState<SecurityAssessment | null>(null);
  const [sessions, setSessions] = React.useState<Array<{ id: string; userAgent: string | null; ipAddress: string | null; isCurrent: boolean; createdAt: string }>>([]);
  const [error, setError] = React.useState('');

  const load = React.useCallback(async () => {
    setError('');
    try {
      const [sRes, sessRes, assessRes] = await Promise.all([
        fetch('/api/v1/settings?scopeType=institution'),
        fetch('/api/v1/auth/sessions'),
        fetch('/api/v1/security/assessment'),
      ]);
      const sData = await sRes.json();
      const sessData = await sessRes.json();
      if (!sRes.ok) {
        setError(sData.error ?? 'Failed to load security settings');
        return;
      }
      setSettings((sData.settings ?? []).filter((s: SettingItem) => s.category === 'Security' || s.category === 'Authentication'));
      setSessions(sessData.sessions ?? []);
      if (assessRes.ok) {
        setAssessment(await assessRes.json());
      }
    } catch {
      setError('Failed to load security configuration');
    }
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  const updateSetting = async (key: string, value: unknown) => {
    const res = await fetch('/api/v1/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key, scopeType: 'institution', scopeId: 'self', value }),
    });
    if (res.ok) {
      toast({ title: 'Security policy updated', variant: 'success' });
      load();
    } else {
      const d = await res.json();
      toast({ title: 'Update failed', description: d.error, variant: 'error' });
    }
  };

  const revokeSession = async (sessionId: string) => {
    const res = await fetch(`/api/v1/auth/sessions?sessionId=${encodeURIComponent(sessionId)}`, { method: 'DELETE' });
    if (res.ok) {
      toast({ title: 'Session revoked', variant: 'success' });
      load();
    }
  };

  if (error) return <ErrorState description={error} onRetry={load} />;
  if (!settings) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Security & Access Controls"
        description="Configure authentication policies, inspect live security checks, and audit active user sessions."
      />

      {assessment ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center justify-between">
              <span className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[var(--acedra-primary-interactive)]" />
                Live Security &amp; Hardening Assessment
              </span>
              <span className="text-[11px] font-normal text-[var(--acedra-text-muted)]">
                MFA Adoption: {assessment.metrics.mfaPercent}% ({assessment.metrics.mfaEnabledUsers}/{assessment.metrics.totalUsers}) · Driver: {assessment.metrics.dbDriver.toUpperCase()}
              </span>
            </CardTitle>
          </CardHeader>
          <CardContent className="divide-y divide-[var(--acedra-border)] text-xs">
            {assessment.checks.map((chk) => (
              <div key={chk.key} className="flex flex-col gap-1 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="font-semibold text-[var(--acedra-text-primary)]">{chk.label}</p>
                  <p className="text-[var(--acedra-text-secondary)]">{chk.evidence}</p>
                </div>
                <Badge variant={chk.status === 'pass' ? 'success' : 'warning'}>
                  {chk.status === 'pass' ? 'Verified' : 'Attention'}
                </Badge>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-[var(--acedra-primary-interactive)]" />
            Authentication & Session Policies
          </CardTitle>
        </CardHeader>
        <CardContent className="divide-y divide-[var(--acedra-border)]">
          {settings.map((s) => (
            <div key={s.key} className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <p className="text-xs font-semibold text-[var(--acedra-text-primary)]">{s.label}</p>
                  <Badge variant="neutral">{s.source}</Badge>
                </div>
                <p className="mt-0.5 text-xs text-[var(--acedra-text-secondary)]">{s.description}</p>
              </div>
              {s.valueType === 'boolean' ? (
                <Switch
                  aria-label={s.label}
                  checked={Boolean(s.value)}
                  disabled={s.lockedByParent}
                  onCheckedChange={(checked) => updateSetting(s.key, checked)}
                />
              ) : (
                <div className="flex items-center gap-2">
                  <FormField label="">
                    <Input
                      type="number"
                      className="w-28"
                      defaultValue={String(s.value)}
                      disabled={s.lockedByParent}
                      onBlur={(e) => updateSetting(s.key, Number(e.target.value))}
                    />
                  </FormField>
                </div>
              )}
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[var(--acedra-success)]" />
            Your Active Sessions
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="divide-y divide-[var(--acedra-border)]">
            {sessions.map((sess) => (
              <div key={sess.id} className="flex items-center justify-between py-3 text-xs">
                <div>
                  <p className="font-medium text-[var(--acedra-text-primary)]">
                    {sess.userAgent ?? 'Authenticated Session'}{' '}
                    {sess.isCurrent ? <Badge variant="success">Current</Badge> : null}
                  </p>
                  <p className="text-[var(--acedra-text-secondary)]">
                    IP: {sess.ipAddress ?? 'local'} · Started {new Date(sess.createdAt).toLocaleString()}
                  </p>
                </div>
                {!sess.isCurrent ? (
                  <Button variant="outline" size="sm" onClick={() => revokeSession(sess.id)}>
                    Revoke
                  </Button>
                ) : null}
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
