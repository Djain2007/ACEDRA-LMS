'use client';

import * as React from 'react';
import { KeyRound, Plus } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Dialog,
  DialogContent,
  ErrorState,
  FormField,
  Input,
  PageHeader,
  PageSkeleton,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
} from '@/components/ui';
import { useToast } from '@/components/providers/ToastProvider';

interface IntegrationsData {
  integrations: Array<{ id: string; integrationType: string; name: string; enabled: boolean; hasSecrets: boolean }>;
  ssoProviders: Array<{ id: string; providerType: string; name: string; slug: string; enabled: boolean }>;
  apiKeys: Array<{ id: string; name: string; keyPrefix: string; revokedAt: string | null; createdAt: string }>;
  webhooks: Array<{ id: string; name: string; targetUrl: string; enabled: boolean }>;
  ltiTools: Array<{ id: string; name: string; clientId: string; launchUrl: string; enabled: boolean }>;
}

export default function AdminIntegrationsPage() {
  const { toast } = useToast();
  const [data, setData] = React.useState<IntegrationsData | null>(null);
  const [newKeyName, setNewKeyName] = React.useState('');
  const [revealedKey, setRevealedKey] = React.useState('');
  const [ssoOpen, setSsoOpen] = React.useState(false);
  const [ssoName, setSsoName] = React.useState('');
  const [ssoSlug, setSsoSlug] = React.useState('');
  const [ssoAuthUrl, setSsoAuthUrl] = React.useState('');
  const [qtiXml, setQtiXml] = React.useState('');
  const [qtiTitle, setQtiTitle] = React.useState('Imported QTI Bank');
  const [error, setError] = React.useState('');

  const load = React.useCallback(async () => {
    try {
      const res = await fetch('/api/v1/integrations');
      const d = await res.json();
      if (!res.ok) setError(d.error ?? 'Failed to load integrations');
      else setData(d);
    } catch {
      setError('Failed to fetch integrations');
    }
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  const createApiKey = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/v1/integrations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'api_key', name: newKeyName, scopes: ['read', 'write'] }),
    });
    const d = await res.json();
    if (res.ok) {
      setRevealedKey(d.plaintextKey);
      setNewKeyName('');
      load();
    }
  };

  const revokeKey = async (keyId: string) => {
    await fetch('/api/v1/integrations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'revoke_api_key', keyId }),
    });
    load();
  };

  const createSso = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/v1/integrations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: 'sso',
        providerType: 'oidc',
        name: ssoName,
        slug: ssoSlug,
        authorizationUrl: ssoAuthUrl,
        enabled: true,
      }),
    });
    if (res.ok) {
      toast({ title: 'SSO provider added', variant: 'success' });
      setSsoOpen(false);
      setSsoName('');
      setSsoSlug('');
      load();
    }
  };

  const importQti = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/v1/standards', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'qti_xml', bankTitle: qtiTitle, xmlText: qtiXml }),
    });
    const d = await res.json();
    if (res.ok) {
      toast({ title: `Imported ${d.importedCount} QTI items`, variant: 'success' });
      setQtiXml('');
    } else {
      toast({ title: 'QTI import failed', description: d.error, variant: 'error' });
    }
  };

  if (error) return <ErrorState description={error} onRetry={load} />;
  if (!data) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Integrations, API Keys & Open Standards"
        description="Configure SSO providers, REST API keys, webhooks, LTI 1.3 tools, and 1EdTech standards exchange."
      />

      <Tabs defaultValue="keys">
        <TabsList>
          <TabsTrigger value="keys">API Keys ({data.apiKeys.length})</TabsTrigger>
          <TabsTrigger value="sso">SSO Providers ({data.ssoProviders.length})</TabsTrigger>
          <TabsTrigger value="lti">LTI 1.3 & Webhooks</TabsTrigger>
          <TabsTrigger value="standards">QTI / OneRoster / CC</TabsTrigger>
        </TabsList>

        <TabsContent value="keys" className="space-y-4">
          <Card>
            <CardHeader><CardTitle>Create REST API Key</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <form onSubmit={createApiKey} className="flex gap-2 max-w-md">
                <Input value={newKeyName} onChange={(e) => setNewKeyName(e.target.value)} placeholder="SIS Sync Service" required />
                <Button type="submit" size="sm"><KeyRound className="h-3.5 w-3.5" /> Generate</Button>
              </form>
              {revealedKey ? (
                <div className="rounded border border-[var(--acedra-warning-border)] bg-[var(--acedra-warning-bg)] p-3 text-xs">
                  <p className="font-semibold">Copy this key now — it will not be displayed again:</p>
                  <code className="break-all">{revealedKey}</code>
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardContent className="divide-y divide-[var(--acedra-border)] text-xs">
              {data.apiKeys.map((k) => (
                <div key={k.id} className="flex items-center justify-between py-3">
                  <div>
                    <p className="font-semibold">{k.name}</p>
                    <p className="text-[var(--acedra-text-secondary)]">Prefix: <code>{k.keyPrefix}***</code></p>
                  </div>
                  {k.revokedAt ? (
                    <Badge variant="error">Revoked</Badge>
                  ) : (
                    <Button variant="outline" size="sm" onClick={() => revokeKey(k.id)}>Revoke</Button>
                  )}
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="sso" className="space-y-4">
          <div className="flex justify-end">
            <Button size="sm" onClick={() => setSsoOpen(true)}><Plus className="h-4 w-4" /> Add OIDC/SAML Provider</Button>
          </div>
          <Card>
            <CardContent className="divide-y divide-[var(--acedra-border)] text-xs">
              {data.ssoProviders.map((s) => (
                <div key={s.id} className="flex items-center justify-between py-3">
                  <div>
                    <p className="font-semibold">{s.name}</p>
                    <p className="text-[var(--acedra-text-secondary)]">{s.providerType.toUpperCase()} · Slug: {s.slug}</p>
                  </div>
                  <Badge variant={s.enabled ? 'success' : 'neutral'}>{s.enabled ? 'Enabled' : 'Disabled'}</Badge>
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="lti">
          <Card>
            <CardHeader><CardTitle>LTI 1.3 Platform JWKS Endpoint</CardTitle></CardHeader>
            <CardContent className="text-xs space-y-2">
              <p className="text-[var(--acedra-text-secondary)]">Share this public JWKS endpoint with external LTI 1.3 tools:</p>
              <code>/api/v1/lti/jwks</code>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="standards">
          <Card>
            <CardHeader><CardTitle>Import QTI 3.0 XML Question Bank</CardTitle></CardHeader>
            <CardContent>
              <form onSubmit={importQti} className="space-y-3">
                <FormField label="Target Bank Title" required>
                  <Input value={qtiTitle} onChange={(e) => setQtiTitle(e.target.value)} required />
                </FormField>
                <FormField label="QTI XML Payload" required>
                  <Textarea rows={6} className="font-mono text-xs" value={qtiXml} onChange={(e) => setQtiXml(e.target.value)} required />
                </FormField>
                <Button type="submit" size="sm">Import QTI XML</Button>
              </form>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <Dialog open={ssoOpen} onOpenChange={setSsoOpen}>
        <DialogContent title="Configure SSO Provider">
          <form onSubmit={createSso} className="space-y-4">
            <FormField label="Provider name" required>
              <Input value={ssoName} onChange={(e) => setSsoName(e.target.value)} placeholder="Organization SSO" required />
            </FormField>
            <FormField label="Slug" required>
              <Input value={ssoSlug} onChange={(e) => setSsoSlug(e.target.value)} placeholder="org-sso" required />
            </FormField>
            <FormField label="OIDC Authorization URL">
              <Input value={ssoAuthUrl} onChange={(e) => setSsoAuthUrl(e.target.value)} placeholder="https://sso.your-domain.com/oauth2/authorize" />
            </FormField>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setSsoOpen(false)}>Cancel</Button>
              <Button type="submit">Save Provider</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
