'use client';

import * as React from 'react';
import {
  CheckCircle2,
  Play,
  Puzzle,
  RotateCcw,
  ShieldCheck,
  Trash2,
  UploadCloud,
  XCircle,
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
  PageHeader,
  PageSkeleton,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@/components/ui';
import { useToast } from '@/components/providers/ToastProvider';

interface PluginRow {
  id: string;
  name: string;
  version: string;
  installedVersion: string;
  previousVersion: string | null;
  category: string;
  description: string;
  author: string;
  minAcedraVersion: string;
  isBuiltin: boolean;
  isCore: boolean;
  enabled: boolean;
  healthStatus: string;
  permissionsJson: string[];
  extensionPointsJson: string[];
}

interface PackageRow {
  id: string;
  pluginId: string;
  version: string;
  checksumSha256: string;
  validationStatus: string;
  manifestJson: {
    name?: string;
    description?: string;
    author?: string;
    permissions?: string[];
    hooks?: string[];
  };
  validationReportJson: {
    fileList?: string[];
    warnings?: string[];
    totalUncompressedBytes?: number;
  };
  createdAt: string;
}

interface HistoryRow {
  id: string;
  pluginId: string;
  action: string;
  fromVersion: string | null;
  toVersion: string | null;
  createdAt: string;
}

export default function AdminPluginsPage() {
  const { toast } = useToast();
  const [plugins, setPlugins] = React.useState<PluginRow[] | null>(null);
  const [packages, setPackages] = React.useState<PackageRow[]>([]);
  const [history, setHistory] = React.useState<HistoryRow[]>([]);
  const [uploading, setUploading] = React.useState(false);
  const [dragActive, setDragActive] = React.useState(false);
  const [sandboxOutput, setSandboxOutput] = React.useState<string | null>(null);
  const [error, setError] = React.useState('');
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  const load = React.useCallback(async () => {
    setError('');
    try {
      const res = await fetch('/api/v1/plugins');
      const d = await res.json();
      if (!res.ok) {
        setError(d.error ?? 'Failed to load plugins');
      } else {
        setPlugins(d.plugins ?? []);
        setPackages(d.packages ?? []);
        setHistory(d.history ?? []);
      }
    } catch {
      setError('Failed to fetch plugin registry');
    }
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  const handleUploadFile = async (file: File) => {
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('package', file);
      const res = await fetch('/api/v1/plugins/upload', {
        method: 'POST',
        body: fd,
      });
      const d = await res.json();
      if (!res.ok) {
        toast({ title: 'Package rejected', description: d.error, variant: 'error' });
      } else {
        toast({
          title: 'Package validated & queued for review',
          description: `${d.package.pluginId} v${d.package.version} passed static security scan.`,
          variant: 'success',
        });
        await load();
      }
    } finally {
      setUploading(false);
    }
  };

  const runAction = async (payload: Record<string, unknown>, successMsg: string) => {
    const res = await fetch('/api/v1/plugins', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const d = await res.json();
    if (!res.ok) {
      toast({ title: 'Action failed', description: d.error, variant: 'error' });
      return null;
    }
    toast({ title: successMsg, variant: 'success' });
    await load();
    return d;
  };

  const testHook = async (plugin: PluginRow) => {
    const hookName = plugin.extensionPointsJson[0] ?? 'onEvent';
    const d = await runAction(
      {
        action: 'test_hook',
        pluginId: plugin.id,
        hookName,
        payload: { courseTitle: 'Sample Verification Course', participant: 'Sandbox Tester' },
      },
      `Executed ${hookName} cleanly inside VM sandbox`,
    );
    if (d?.result) {
      setSandboxOutput(JSON.stringify(d.result, null, 2));
    }
  };

  if (error) return <ErrorState description={error} onRetry={load} />;
  if (!plugins) return <PageSkeleton />;

  const pendingPackages = packages.filter((p) => p.validationStatus === 'pending_review');

  return (
    <div className="space-y-6">
      <PageHeader
        title="Plugins & Extension Registry"
        description="Upload ZIP extension packages with strict manifest/security inspection, approve installations, and execute hooks inside an isolated VM sandbox."
      />

      {/* Upload Dropzone */}
      <Card>
        <CardHeader>
          <CardTitle>Upload Plugin Package (.zip)</CardTitle>
        </CardHeader>
        <CardContent>
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              const f = e.dataTransfer.files[0];
              if (f) handleUploadFile(f);
            }}
            className={`flex flex-col items-center justify-center rounded-[var(--acedra-radius-md)] border-2 border-dashed p-6 text-center transition-colors ${
              dragActive
                ? 'border-[var(--acedra-primary-interactive)] bg-[var(--acedra-primary-subtle)]'
                : 'border-[var(--acedra-border)] bg-[var(--acedra-surface-subtle)]/40'
            }`}
          >
            <UploadCloud className="h-7 w-7 text-[var(--acedra-primary-interactive)]" />
            <p className="mt-2 text-xs font-semibold text-[var(--acedra-text-primary)]">
              Drag &amp; drop a signed/validated Acedra plugin `.zip` package here
            </p>
            <p className="mt-1 text-[11px] text-[var(--acedra-text-secondary)]">
              Enforces 5 MB archive limit, traversal/symlink rejection, strict `manifest.json` semver, and static host-escape scan.
            </p>
            <input
              ref={fileInputRef}
              type="file"
              accept=".zip"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleUploadFile(f);
              }}
            />
            <Button
              type="button"
              size="sm"
              className="mt-3"
              loading={uploading}
              onClick={() => fileInputRef.current?.click()}
            >
              Select .zip Package
            </Button>
          </div>
        </CardContent>
      </Card>

      {sandboxOutput ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center justify-between text-sm">
              <span>Isolated VM Sandbox Execution Output</span>
              <Button size="sm" variant="ghost" onClick={() => setSandboxOutput(null)}>
                Dismiss
              </Button>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <pre className="overflow-x-auto rounded bg-[var(--acedra-surface-subtle)] p-3 text-[11px] font-mono">
              {sandboxOutput}
            </pre>
          </CardContent>
        </Card>
      ) : null}

      <Tabs defaultValue="installed">
        <TabsList>
          <TabsTrigger value="installed">Installed ({plugins.length})</TabsTrigger>
          <TabsTrigger value="pending">Pending Review ({pendingPackages.length})</TabsTrigger>
          <TabsTrigger value="history">Install History ({history.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="installed">
          <div className="grid gap-4 md:grid-cols-2">
            {plugins.map((p) => (
              <Card key={p.id}>
                <CardHeader>
                  <div className="flex items-center gap-2">
                    <Puzzle className="h-4 w-4 text-[var(--acedra-primary-interactive)]" />
                    <div>
                      <CardTitle className="text-sm">{p.name}</CardTitle>
                      <p className="text-[11px] text-[var(--acedra-text-muted)]">
                        v{p.installedVersion} · {p.category} · {p.author}
                      </p>
                    </div>
                  </div>
                  <Switch
                    aria-label={`Toggle ${p.name}`}
                    checked={p.enabled}
                    disabled={p.isCore}
                    onCheckedChange={(v) => runAction({ pluginId: p.id, enabled: v }, `${p.name} ${v ? 'enabled' : 'disabled'}`)}
                  />
                </CardHeader>
                <CardContent className="space-y-3 text-xs">
                  <p className="text-[var(--acedra-text-secondary)]">{p.description}</p>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant={p.healthStatus === 'healthy' ? 'success' : 'warning'}>{p.healthStatus}</Badge>
                    {p.isCore ? <Badge variant="primary">Core Module</Badge> : null}
                    {!p.isBuiltin ? <Badge variant="info">Uploaded Extension</Badge> : null}
                    {p.permissionsJson.map((perm) => (
                      <Badge key={perm} variant="neutral">{perm}</Badge>
                    ))}
                  </div>
                  {!p.isBuiltin ? (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {p.extensionPointsJson.length > 0 && p.enabled ? (
                        <Button size="sm" variant="secondary" onClick={() => testHook(p)}>
                          <Play className="mr-1 h-3 w-3" />
                          Run Sandbox Hook
                        </Button>
                      ) : null}
                      {p.previousVersion ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => runAction({ action: 'rollback', pluginId: p.id }, `Rolled back ${p.name}`)}
                        >
                          <RotateCcw className="mr-1 h-3 w-3" />
                          Rollback to v{p.previousVersion}
                        </Button>
                      ) : null}
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => runAction({ action: 'uninstall', pluginId: p.id }, `Uninstalled ${p.name}`)}
                      >
                        <Trash2 className="mr-1 h-3 w-3" />
                        Uninstall
                      </Button>
                    </div>
                  ) : null}
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>

        <TabsContent value="pending">
          {pendingPackages.length === 0 ? (
            <EmptyState
              title="No packages awaiting review"
              description="Uploaded ZIP plugins undergo manifest, permission, and SHA-256 verification before approval."
            />
          ) : (
            <div className="space-y-4">
              {pendingPackages.map((pkg) => (
                <Card key={pkg.id}>
                  <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-1.5 text-xs">
                      <div className="flex items-center gap-2">
                        <ShieldCheck className="h-4 w-4 text-[var(--acedra-primary-interactive)]" />
                        <span className="text-sm font-semibold text-[var(--acedra-text-primary)]">
                          {pkg.manifestJson.name ?? pkg.pluginId} v{pkg.version}
                        </span>
                        <Badge variant="warning">Pending Approval</Badge>
                      </div>
                      <p className="text-[var(--acedra-text-secondary)]">{pkg.manifestJson.description}</p>
                      <p className="font-mono text-[11px] text-[var(--acedra-text-muted)]">
                        SHA-256: {pkg.checksumSha256}
                      </p>
                      <div className="flex flex-wrap gap-1">
                        {(pkg.manifestJson.permissions ?? []).map((perm) => (
                          <Badge key={perm} variant="neutral">{perm}</Badge>
                        ))}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        onClick={() => runAction({ action: 'approve_package', packageId: pkg.id }, `Installed ${pkg.pluginId} v${pkg.version}`)}
                      >
                        <CheckCircle2 className="mr-1 h-3.5 w-3.5" />
                        Approve &amp; Install
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() => runAction({ action: 'reject_package', packageId: pkg.id }, `Rejected ${pkg.pluginId}`)}
                      >
                        <XCircle className="mr-1 h-3.5 w-3.5" />
                        Reject
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="history">
          <Card>
            <CardContent className="p-4">
              {history.length === 0 ? (
                <EmptyState title="No lifecycle events recorded" description="Plugin installs, toggles, upgrades, and rollbacks appear here." />
              ) : (
                <div className="divide-y divide-[var(--acedra-border)] text-xs">
                  {history.map((h) => (
                    <div key={h.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                      <div>
                        <span className="font-semibold text-[var(--acedra-text-primary)]">{h.pluginId}</span>{' '}
                        <Badge variant="neutral">{h.action}</Badge>
                        {h.fromVersion || h.toVersion ? (
                          <span className="ml-2 text-[var(--acedra-text-secondary)]">
                            {h.fromVersion ? `${h.fromVersion} → ` : ''}
                            {h.toVersion ?? ''}
                          </span>
                        ) : null}
                      </div>
                      <span className="text-[var(--acedra-text-muted)]">
                        {new Date(h.createdAt).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
