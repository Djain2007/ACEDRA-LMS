'use client';

import * as React from 'react';
import {
  CheckCircle2,
  Eye,
  Mail,
  RefreshCw,
  RotateCcw,
  Send,
  Server,
  ShieldAlert,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  ErrorState,
  FormField,
  Input,
  PageHeader,
  PageSkeleton,
  Select,
  StatCard,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
} from '@/components/ui';
import { useToast } from '@/components/providers/ToastProvider';

interface EmailConfigState {
  providerType: 'smtp' | 'console';
  host: string;
  port: number;
  authMethod: 'login' | 'plain' | 'cram-md5' | 'none';
  username: string;
  hasPassword: boolean;
  securityMode: 'starttls' | 'tls' | 'none';
  timeoutMs: number;
  senderEmail: string;
  senderName: string;
  replyToEmail: string;
  defaultFooter: string;
  defaultLanguage: string;
  enabled: boolean;
  lastVerifiedAt: string | null;
  lastTestError: string | null;
}

interface PolicyRow {
  id: string;
  eventKey: string;
  category: string;
  label: string;
  description: string;
  enabled: boolean;
  emailEnabled: boolean;
  inAppEnabled: boolean;
  recipientRolesJson: string[];
  isMandatory: boolean;
}

interface TemplateRow {
  id: string;
  templateKey: string;
  label: string;
  category: string;
  subject: string;
  htmlBody: string;
  textBody: string;
  isCustomized: boolean;
  allowedVariables: string[];
}

interface DeliveryLogRow {
  id: string;
  eventKey: string;
  recipientEmail: string;
  subject: string;
  status: string;
  attemptCount: number;
  providerMessageId: string | null;
  errorDetails: string | null;
  sentAt: string | null;
  createdAt: string;
}

export default function AdminEmailSettingsPage() {
  const { toast } = useToast();
  const [config, setConfig] = React.useState<EmailConfigState | null>(null);
  const [passwordInput, setPasswordInput] = React.useState('');
  const [testRecipient, setTestRecipient] = React.useState('');
  const [policies, setPolicies] = React.useState<PolicyRow[]>([]);
  const [templates, setTemplates] = React.useState<TemplateRow[]>([]);
  const [selectedTplKey, setSelectedTplKey] = React.useState<string>('');
  const [tplSubject, setTplSubject] = React.useState('');
  const [tplHtml, setTplHtml] = React.useState('');
  const [tplText, setTplText] = React.useState('');
  const [previewHtml, setPreviewHtml] = React.useState<string | null>(null);
  const [previewSubject, setPreviewSubject] = React.useState<string | null>(null);

  const [logs, setLogs] = React.useState<DeliveryLogRow[]>([]);
  const [logStats, setLogStats] = React.useState({ total: 0, sent: 0, queued: 0, failed: 0 });
  const [statusFilter, setStatusFilter] = React.useState('');

  const [savingConfig, setSavingConfig] = React.useState(false);
  const [verifying, setVerifying] = React.useState(false);
  const [sendingTest, setSendingTest] = React.useState(false);
  const [error, setError] = React.useState('');

  const loadAll = React.useCallback(async () => {
    setError('');
    try {
      const [cfgRes, polRes, tplRes, logsRes] = await Promise.all([
        fetch('/api/v1/email/config'),
        fetch('/api/v1/email/policies'),
        fetch('/api/v1/email/templates'),
        fetch(`/api/v1/email/logs${statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : ''}`),
      ]);
      const cfgJson = await cfgRes.json();
      if (!cfgRes.ok) {
        setError(cfgJson.error ?? 'Failed to load email settings');
        return;
      }
      setConfig(cfgJson.config);

      if (polRes.ok) {
        const pJson = await polRes.json();
        setPolicies(pJson.policies ?? []);
      }
      if (tplRes.ok) {
        const tJson = await tplRes.json();
        const tList: TemplateRow[] = tJson.templates ?? [];
        setTemplates(tList);
        if (tList.length > 0 && !selectedTplKey) {
          const first = tList[0]!;
          setSelectedTplKey(first.templateKey);
          setTplSubject(first.subject);
          setTplHtml(first.htmlBody);
          setTplText(first.textBody);
        }
      }
      if (logsRes.ok) {
        const lJson = await logsRes.json();
        setLogs(lJson.logs ?? []);
        setLogStats(lJson.stats ?? { total: 0, sent: 0, queued: 0, failed: 0 });
      }
    } catch {
      setError('Failed to connect to email settings API.');
    }
  }, [selectedTplKey, statusFilter]);

  React.useEffect(() => {
    loadAll();
  }, [loadAll]);

  const selectTemplate = (key: string) => {
    setSelectedTplKey(key);
    setPreviewHtml(null);
    setPreviewSubject(null);
    const found = templates.find((t) => t.templateKey === key);
    if (found) {
      setTplSubject(found.subject);
      setTplHtml(found.htmlBody);
      setTplText(found.textBody);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!config) return;
    setSavingConfig(true);
    try {
      const res = await fetch('/api/v1/email/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...config,
          password: passwordInput || undefined,
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        toast({ title: 'Save failed', description: d.error, variant: 'error' });
      } else {
        setPasswordInput('');
        toast({ title: 'SMTP settings saved', variant: 'success' });
        await loadAll();
      }
    } finally {
      setSavingConfig(false);
    }
  };

  const handleVerifySmtp = async () => {
    if (!config) return;
    setVerifying(true);
    try {
      const res = await fetch('/api/v1/email/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'verify',
          overrideConfig: {
            ...config,
            password: passwordInput || undefined,
          },
        }),
      });
      const d = await res.json();
      toast({
        title: d.verified ? 'SMTP Verified' : 'SMTP Verification Failed',
        description: d.error || d.message,
        variant: d.verified ? 'success' : 'error',
      });
      await loadAll();
    } finally {
      setVerifying(false);
    }
  };

  const handleSendTest = async () => {
    if (!config) return;
    setSendingTest(true);
    try {
      const res = await fetch('/api/v1/email/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'send_test',
          recipientEmail: testRecipient.trim() || undefined,
          overrideConfig: {
            ...config,
            password: passwordInput || undefined,
          },
        }),
      });
      const d = await res.json();
      toast({
        title: d.accepted ? 'Test email accepted by relay' : 'Test email failed',
        description: d.accepted
          ? `${String(d.providerType ?? '').toUpperCase()} Message ID: ${d.messageId}`
          : d.error || d.response,
        variant: d.accepted ? 'success' : 'error',
      });
      await loadAll();
    } finally {
      setSendingTest(false);
    }
  };

  const updatePolicy = async (eventKey: string, patch: Partial<PolicyRow>) => {
    const res = await fetch('/api/v1/email/policies', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ eventKey, ...patch }),
    });
    const d = await res.json();
    if (!res.ok) {
      toast({ title: 'Policy update blocked', description: d.error, variant: 'error' });
      return;
    }
    setPolicies((prev) => prev.map((p) => (p.eventKey === eventKey ? d.policy : p)));
    toast({ title: 'Policy updated', variant: 'success' });
  };

  const handleSaveTemplate = async () => {
    const res = await fetch('/api/v1/email/templates', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        templateKey: selectedTplKey,
        subject: tplSubject,
        htmlBody: tplHtml,
        textBody: tplText,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      toast({ title: 'Template validation failed', description: d.error, variant: 'error' });
      return;
    }
    toast({ title: 'Email template saved', variant: 'success' });
    await loadAll();
  };

  const handlePreviewTemplate = async () => {
    const res = await fetch('/api/v1/email/templates', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'preview',
        templateKey: selectedTplKey,
        subject: tplSubject,
        htmlBody: tplHtml,
        textBody: tplText,
      }),
    });
    const d = await res.json();
    if (res.ok && d.rendered) {
      setPreviewSubject(d.rendered.subject);
      setPreviewHtml(d.rendered.html);
    }
  };

  const handleResetTemplate = async () => {
    const res = await fetch('/api/v1/email/templates', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'reset_default', templateKey: selectedTplKey }),
    });
    const d = await res.json();
    if (res.ok && d.template) {
      setTplSubject(d.template.subject);
      setTplHtml(d.template.htmlBody);
      setTplText(d.template.textBody);
      toast({ title: 'Restored default template', variant: 'success' });
      await loadAll();
    }
  };

  const handleRetryLog = async (logId: string) => {
    const res = await fetch('/api/v1/email/logs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'retry', logId }),
    });
    if (res.ok) {
      toast({ title: 'Delivery retried', variant: 'success' });
      loadAll();
    } else {
      toast({ title: 'Retry failed', variant: 'error' });
    }
  };

  const handleProcessQueue = async () => {
    const res = await fetch('/api/v1/email/logs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'process_queue' }),
    });
    if (res.ok) {
      const d = await res.json();
      toast({ title: 'Queue processed', description: `Processed ${d.processed}, failed ${d.failed}`, variant: 'info' });
      loadAll();
    }
  };

  if (error) return <ErrorState description={error} onRetry={loadAll} />;
  if (!config) return <PageSkeleton />;

  const policyCategories = Array.from(new Set(policies.map((p) => p.category)));
  const activeTemplate = templates.find((t) => t.templateKey === selectedTplKey);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Email, SMTP & Notification Policies"
        description="Configure institutional mail transport, event policies across 8 categories, editable HTML templates, and background delivery logs."
      />

      <Tabs defaultValue="smtp">
        <TabsList>
          <TabsTrigger value="smtp">SMTP Server</TabsTrigger>
          <TabsTrigger value="policies">Notification Policies ({policies.length})</TabsTrigger>
          <TabsTrigger value="templates">Email Templates ({templates.length})</TabsTrigger>
          <TabsTrigger value="delivery">Delivery Center ({logStats.total})</TabsTrigger>
        </TabsList>

        {/* TAB 1: SMTP SERVER */}
        <TabsContent value="smtp">
          <div className="grid gap-6 lg:grid-cols-12">
            <Card className="lg:col-span-8">
              <CardHeader>
                <CardTitle className="flex items-center justify-between">
                  <span>Institutional Mail Transport</span>
                  <Badge variant={config.enabled && config.providerType === 'smtp' ? 'success' : 'neutral'}>
                    {config.enabled && config.providerType === 'smtp' ? 'SMTP Enabled' : 'Console Mode'}
                  </Badge>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleSaveConfig} className="space-y-4">
                  <div className="flex items-center justify-between rounded-[var(--acedra-radius-md)] border border-[var(--acedra-border)] bg-[var(--acedra-surface-subtle)] p-3">
                    <div>
                      <p className="text-xs font-semibold text-[var(--acedra-text-primary)]">Enable External SMTP Relay</p>
                      <p className="text-[11px] text-[var(--acedra-text-secondary)]">
                        When disabled, messages are captured locally by the console mailer without contacting external relays.
                      </p>
                    </div>
                    <Switch
                      aria-label="Enable external SMTP relay"
                      checked={config.enabled}
                      onCheckedChange={(checked) =>
                        setConfig({ ...config, enabled: checked, providerType: checked ? 'smtp' : 'console' })
                      }
                    />
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <FormField label="Provider Mode">
                      <Select
                        value={config.providerType}
                        onChange={(e) => setConfig({ ...config, providerType: e.target.value as 'smtp' | 'console' })}
                      >
                        <option value="smtp">External SMTP Relay</option>
                        <option value="console">Local Console Capture (Dev/Testing)</option>
                      </Select>
                    </FormField>
                    <FormField label="Security Mode">
                      <Select
                        value={config.securityMode}
                        onChange={(e) => setConfig({ ...config, securityMode: e.target.value as 'starttls' | 'tls' | 'none' })}
                      >
                        <option value="starttls">STARTTLS (Port 587)</option>
                        <option value="tls">Implicit SSL/TLS (Port 465)</option>
                        <option value="none">None (Trusted Relay Only)</option>
                      </Select>
                    </FormField>
                    <FormField label="SMTP Host">
                      <Input
                        value={config.host}
                        onChange={(e) => setConfig({ ...config, host: e.target.value })}
                        placeholder="smtp.sendgrid.net"
                      />
                    </FormField>
                    <FormField label="Port">
                      <Input
                        type="number"
                        value={config.port}
                        onChange={(e) => setConfig({ ...config, port: Number(e.target.value) || 587 })}
                      />
                    </FormField>
                    <FormField label="Authentication Method">
                      <Select
                        value={config.authMethod}
                        onChange={(e) => setConfig({ ...config, authMethod: e.target.value as EmailConfigState['authMethod'] })}
                      >
                        <option value="login">LOGIN</option>
                        <option value="plain">PLAIN</option>
                        <option value="cram-md5">CRAM-MD5</option>
                        <option value="none">None</option>
                      </Select>
                    </FormField>
                    <FormField label="Timeout (ms)">
                      <Input
                        type="number"
                        value={config.timeoutMs}
                        onChange={(e) => setConfig({ ...config, timeoutMs: Number(e.target.value) || 10000 })}
                      />
                    </FormField>
                    <FormField label="SMTP Username">
                      <Input
                        value={config.username}
                        onChange={(e) => setConfig({ ...config, username: e.target.value })}
                      />
                    </FormField>
                    <FormField
                      label="SMTP Password"
                      hint={config.hasPassword ? 'Encrypted password stored (leave blank to preserve).' : 'Stored encrypted at rest.'}
                    >
                      <Input
                        type="password"
                        value={passwordInput}
                        onChange={(e) => setPasswordInput(e.target.value)}
                        placeholder={config.hasPassword ? '••••••••••••' : 'Enter SMTP password'}
                      />
                    </FormField>
                    <FormField label="From Email Address">
                      <Input
                        type="email"
                        value={config.senderEmail}
                        onChange={(e) => setConfig({ ...config, senderEmail: e.target.value })}
                        placeholder="noreply@institution.org"
                      />
                    </FormField>
                    <FormField label="From Display Name">
                      <Input
                        value={config.senderName}
                        onChange={(e) => setConfig({ ...config, senderName: e.target.value })}
                        placeholder="Institution Name"
                      />
                    </FormField>
                    <FormField label="Reply-To Email">
                      <Input
                        type="email"
                        value={config.replyToEmail}
                        onChange={(e) => setConfig({ ...config, replyToEmail: e.target.value })}
                        placeholder="support@institution.org"
                      />
                    </FormField>
                    <FormField label="Default Footer">
                      <Input
                        value={config.defaultFooter}
                        onChange={(e) => setConfig({ ...config, defaultFooter: e.target.value })}
                        placeholder="© Institution Name"
                      />
                    </FormField>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 pt-2">
                    <Button type="submit" loading={savingConfig}>
                      Save SMTP Configuration
                    </Button>
                    <Button type="button" variant="secondary" loading={verifying} onClick={handleVerifySmtp}>
                      <Server className="mr-1.5 h-3.5 w-3.5" />
                      Verify Connection
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>

            <Card className="lg:col-span-4">
              <CardHeader>
                <CardTitle>Diagnostic Test &amp; Relay Status</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="rounded-[var(--acedra-radius-md)] border border-[var(--acedra-border)] bg-[var(--acedra-surface-subtle)] p-3 text-xs">
                  <div className="flex items-center gap-2 font-semibold text-[var(--acedra-text-primary)]">
                    <CheckCircle2 className="h-4 w-4 text-[var(--acedra-primary-interactive)]" />
                    Last Verification
                  </div>
                  <p className="mt-1 text-[var(--acedra-text-secondary)]">
                    {config.lastVerifiedAt ? new Date(config.lastVerifiedAt).toLocaleString() : 'Not yet verified via SMTP relay'}
                  </p>
                  {config.lastTestError ? (
                    <p className="mt-1 text-[var(--acedra-danger)]">{config.lastTestError}</p>
                  ) : null}
                </div>

                <FormField label="Send Diagnostic Email To">
                  <Input
                    type="email"
                    value={testRecipient}
                    onChange={(e) => setTestRecipient(e.target.value)}
                    placeholder="Leave blank to send to your account"
                  />
                </FormField>
                <Button type="button" className="w-full" loading={sendingTest} onClick={handleSendTest}>
                  <Send className="mr-1.5 h-3.5 w-3.5" />
                  Send Test Email
                </Button>
                <p className="text-[11px] text-[var(--acedra-text-muted)]">
                  Test results report honest SMTP relay acceptance or console capture only; external spam/inbox placement depends on SPF/DKIM/DMARC DNS records.
                </p>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* TAB 2: POLICIES */}
        <TabsContent value="policies">
          <div className="space-y-4">
            {policyCategories.map((cat) => (
              <Card key={cat}>
                <CardHeader>
                  <CardTitle className="capitalize">{cat} Notifications</CardTitle>
                </CardHeader>
                <CardContent className="divide-y divide-[var(--acedra-border)]">
                  {policies
                    .filter((p) => p.category === cat)
                    .map((p) => (
                      <div key={p.eventKey} className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
                        <div className="max-w-xl">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold text-[var(--acedra-text-primary)]">{p.label}</span>
                            <code className="rounded bg-[var(--acedra-surface-subtle)] px-1.5 py-0.5 text-[10px] text-[var(--acedra-text-muted)]">
                              {p.eventKey}
                            </code>
                            {p.isMandatory ? <Badge variant="warning">Mandatory Security</Badge> : null}
                          </div>
                          <p className="mt-1 text-xs text-[var(--acedra-text-secondary)]">{p.description}</p>
                        </div>
                        <div className="flex items-center gap-4">
                          <label className="flex items-center gap-1.5 text-xs text-[var(--acedra-text-secondary)]">
                            <span>Email</span>
                            <Switch
                              aria-label={`Email notifications for ${p.label}`}
                              checked={p.emailEnabled}
                              disabled={p.isMandatory}
                              onCheckedChange={(checked) => updatePolicy(p.eventKey, { emailEnabled: checked })}
                            />
                          </label>
                          <label className="flex items-center gap-1.5 text-xs text-[var(--acedra-text-secondary)]">
                            <span>In-App</span>
                            <Switch
                              aria-label={`In-app notifications for ${p.label}`}
                              checked={p.inAppEnabled}
                              onCheckedChange={(checked) => updatePolicy(p.eventKey, { inAppEnabled: checked })}
                            />
                          </label>
                          <label className="flex items-center gap-1.5 text-xs font-medium text-[var(--acedra-text-primary)]">
                            <span>Active</span>
                            <Switch
                              aria-label={`Enable policy ${p.label}`}
                              checked={p.enabled}
                              disabled={p.isMandatory}
                              onCheckedChange={(checked) => updatePolicy(p.eventKey, { enabled: checked })}
                            />
                          </label>
                        </div>
                      </div>
                    ))}
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>

        {/* TAB 3: TEMPLATES */}
        <TabsContent value="templates">
          <div className="grid gap-6 lg:grid-cols-12">
            <Card className="lg:col-span-4">
              <CardHeader>
                <CardTitle>Notification Templates</CardTitle>
              </CardHeader>
              <CardContent className="max-h-[540px] space-y-1 overflow-y-auto">
                {templates.map((t) => (
                  <button
                    key={t.templateKey}
                    type="button"
                    onClick={() => selectTemplate(t.templateKey)}
                    className={`flex w-full items-center justify-between rounded-[var(--acedra-radius-sm)] px-3 py-2 text-left text-xs transition-colors ${
                      selectedTplKey === t.templateKey
                        ? 'bg-[var(--acedra-primary-subtle)] font-semibold text-[var(--acedra-primary-interactive)]'
                        : 'hover:bg-[var(--acedra-surface-subtle)] text-[var(--acedra-text-primary)]'
                    }`}
                  >
                    <span className="truncate">{t.label}</span>
                    {t.isCustomized ? <Badge variant="primary">Custom</Badge> : null}
                  </button>
                ))}
              </CardContent>
            </Card>

            <Card className="lg:col-span-8">
              <CardHeader>
                <CardTitle className="flex items-center justify-between">
                  <span>{activeTemplate?.label ?? 'Edit Template'}</span>
                  <div className="flex gap-2">
                    <Button type="button" size="sm" variant="secondary" onClick={handlePreviewTemplate}>
                      <Eye className="mr-1 h-3.5 w-3.5" />
                      Preview
                    </Button>
                    <Button type="button" size="sm" variant="ghost" onClick={handleResetTemplate}>
                      <RotateCcw className="mr-1 h-3.5 w-3.5" />
                      Restore Default
                    </Button>
                  </div>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {activeTemplate ? (
                  <div>
                    <p className="mb-1 text-[11px] font-medium text-[var(--acedra-text-secondary)]">Allowed Placeholder Variables</p>
                    <div className="flex flex-wrap gap-1.5">
                      {activeTemplate.allowedVariables.map((v) => (
                        <code
                          key={v}
                          className="rounded border border-[var(--acedra-border)] bg-[var(--acedra-surface-subtle)] px-1.5 py-0.5 text-[11px]"
                        >
                          {`{{${v}}}`}
                        </code>
                      ))}
                    </div>
                  </div>
                ) : null}

                <FormField label="Email Subject">
                  <Input value={tplSubject} onChange={(e) => setTplSubject(e.target.value)} />
                </FormField>
                <FormField label="HTML Body">
                  <Textarea rows={6} value={tplHtml} onChange={(e) => setTplHtml(e.target.value)} />
                </FormField>
                <FormField label="Plain Text Fallback">
                  <Textarea rows={4} value={tplText} onChange={(e) => setTplText(e.target.value)} />
                </FormField>

                <Button type="button" onClick={handleSaveTemplate}>
                  Save Template Override
                </Button>

                {previewHtml ? (
                  <div className="mt-4 rounded-[var(--acedra-radius-md)] border border-[var(--acedra-border)] p-4">
                    <p className="mb-2 text-xs font-semibold text-[var(--acedra-text-primary)]">
                      Rendered Preview: {previewSubject}
                    </p>
                    <div
                      className="rounded border border-[var(--acedra-border)] bg-white p-3 text-xs"
                      dangerouslySetInnerHTML={{ __html: previewHtml }}
                    />
                  </div>
                ) : null}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* TAB 4: DELIVERY CENTER */}
        <TabsContent value="delivery">
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-4">
              <StatCard label="Total Logged" value={logStats.total} icon={<Mail className="h-4 w-4" />} />
              <StatCard label="Relay Accepted" value={logStats.sent} icon={<CheckCircle2 className="h-4 w-4" />} />
              <StatCard label="Queued / Retrying" value={logStats.queued} icon={<RefreshCw className="h-4 w-4" />} />
              <StatCard label="Failed / Bounced" value={logStats.failed} icon={<ShieldAlert className="h-4 w-4" />} />
            </div>

            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <CardTitle>Outbound Email Delivery Logs</CardTitle>
                  <div className="flex items-center gap-2">
                    <Select
                      value={statusFilter}
                      onChange={(e) => setStatusFilter(e.target.value)}
                      className="w-40"
                    >
                      <option value="">All Statuses</option>
                      <option value="sent">Sent</option>
                      <option value="queued">Queued</option>
                      <option value="retrying">Retrying</option>
                      <option value="failed">Failed</option>
                      <option value="bounced">Bounced</option>
                    </Select>
                    <Button type="button" size="sm" variant="secondary" onClick={handleProcessQueue}>
                      <RefreshCw className="mr-1 h-3.5 w-3.5" />
                      Process Queue
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                {logs.length === 0 ? (
                  <EmptyState title="No email deliveries recorded yet" description="Test sends and notification dispatches appear here." />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[var(--acedra-border)] text-[var(--acedra-text-secondary)]">
                        <tr>
                          <th className="py-2 pr-3 font-medium">Event</th>
                          <th className="py-2 pr-3 font-medium">Recipient</th>
                          <th className="py-2 pr-3 font-medium">Subject</th>
                          <th className="py-2 pr-3 font-medium">Status</th>
                          <th className="py-2 pr-3 font-medium">Attempts</th>
                          <th className="py-2 pr-3 font-medium">Error / Message ID</th>
                          <th className="py-2 font-medium text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--acedra-border)]">
                        {logs.map((log) => (
                          <tr key={log.id}>
                            <td className="py-2.5 pr-3 font-mono text-[11px]">{log.eventKey}</td>
                            <td className="py-2.5 pr-3">{log.recipientEmail}</td>
                            <td className="py-2.5 pr-3 max-w-xs truncate">{log.subject}</td>
                            <td className="py-2.5 pr-3">
                              <Badge
                                variant={
                                  log.status === 'sent' || log.status === 'delivered'
                                    ? 'success'
                                    : log.status === 'failed' || log.status === 'bounced'
                                      ? 'error'
                                      : 'warning'
                                }
                              >
                                {log.status}
                              </Badge>
                            </td>
                            <td className="py-2.5 pr-3">{log.attemptCount}</td>
                            <td className="py-2.5 pr-3 max-w-xs truncate text-[var(--acedra-text-secondary)]">
                              {log.errorDetails || log.providerMessageId || '—'}
                            </td>
                            <td className="py-2.5 text-right">
                              {log.status !== 'sent' ? (
                                <Button type="button" size="sm" variant="secondary" onClick={() => handleRetryLog(log.id)}>
                                  Retry
                                </Button>
                              ) : null}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
