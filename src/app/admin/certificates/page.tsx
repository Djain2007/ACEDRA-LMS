'use client';

import * as React from 'react';
import {
  Award,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sliders,
  Trash2,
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

interface CertTemplate {
  id: string;
  name: string;
  titleText: string;
  subtitleText: string;
  bodyTemplate: string;
  signatoryName: string;
  signatoryTitle: string;
  accentColor: string;
  pageSize: string;
  orientation: string;
  sealText: string;
  isDefault: boolean;
}

interface IssuedCert {
  id: string;
  templateId: string | null;
  courseId: string;
  userId: string;
  verificationCode: string;
  certificateNumber: string | null;
  recipientName: string;
  courseTitle: string;
  status: string;
  revokedReason: string | null;
  expiresAt: string | null;
  issuedAt: string;
}

interface IssuanceRule {
  id: string;
  courseId: string | null;
  templateId: string | null;
  autoIssue: boolean;
  requireCourseCompletion: boolean;
  minGradePercent: number;
  minAttendancePercent: number;
  requireAssessments: boolean;
  requireAdminApproval: boolean;
  expiryDays: number | null;
}

interface VerificationLog {
  id: string;
  verificationCode: string;
  resultStatus: string;
  ipAddress: string | null;
  checkedAt: string;
}

export default function AdminCertificatesPage() {
  const { toast } = useToast();
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState('');

  const [templates, setTemplates] = React.useState<CertTemplate[]>([]);
  const [issued, setIssued] = React.useState<IssuedCert[]>([]);
  const [rules, setRules] = React.useState<IssuanceRule[]>([]);
  const [logs, setLogs] = React.useState<VerificationLog[]>([]);
  const [courses, setCourses] = React.useState<Array<{ id: string; code: string; title: string }>>([]);
  const [badges, setBadges] = React.useState<Array<{ id: string; name: string; description: string; criteriaText: string }>>([]);
  const [institutionName, setInstitutionName] = React.useState('Institution');
  const [primaryColor, setPrimaryColor] = React.useState('#172B4D');
  const [summary, setSummary] = React.useState({
    totalIssued: 0,
    activeCount: 0,
    revokedCount: 0,
    expiredCount: 0,
    templateCount: 0,
    ruleCount: 0,
    verificationChecksCount: 0,
  });

  // Template Studio state
  const [editingTplId, setEditingTplId] = React.useState<string>('');
  const [tplName, setTplName] = React.useState('Honors Completion Certificate');
  const [tplTitle, setTplTitle] = React.useState('Certificate of Completion');
  const [tplSubtitle, setTplSubtitle] = React.useState('This proudly certifies that');
  const [tplBody, setTplBody] = React.useState('has successfully fulfilled all curriculum requirements for {{courseTitle}} on {{issuedDate}}.');
  const [tplSignatoryName, setTplSignatoryName] = React.useState('Program Director');
  const [tplSignatoryTitle, setTplSignatoryTitle] = React.useState('Program Administration');
  const [tplSealText, setTplSealText] = React.useState('OFFICIAL SEAL');
  const [tplAccent, setTplAccent] = React.useState('#2563EB');
  const [tplOrientation, setTplOrientation] = React.useState<'landscape' | 'portrait'>('landscape');
  const [tplPageSize, setTplPageSize] = React.useState<'A4' | 'LETTER'>('A4');

  // Filters & Issuance forms
  const [searchQuery, setSearchQuery] = React.useState('');
  const [bulkCourseId, setBulkCourseId] = React.useState('');
  const [bulkTemplateId, setBulkTemplateId] = React.useState('');
  const [revokeReason, setRevokeReason] = React.useState('Administrative revocation');

  // Rule form
  const [ruleCourseId, setRuleCourseId] = React.useState('');
  const [ruleTemplateId, setRuleTemplateId] = React.useState('');
  const [ruleAutoIssue, setRuleAutoIssue] = React.useState(true);
  const [ruleMinGrade, setRuleMinGrade] = React.useState(0);
  const [ruleMinAtt, setRuleMinAtt] = React.useState(0);
  const [ruleExpiryDays, setRuleExpiryDays] = React.useState('');

  // Badge form
  const [badgeName, setBadgeName] = React.useState('');
  const [badgeDesc, setBadgeDesc] = React.useState('');
  const [badgeCriteria, setBadgeCriteria] = React.useState('');

  const load = React.useCallback(async () => {
    setError('');
    try {
      const res = await fetch('/api/v1/certificates');
      const d = await res.json();
      if (!res.ok) {
        setError(d.error ?? 'Failed to load certificates');
        return;
      }
      setTemplates(d.templates ?? []);
      setIssued(d.issued ?? []);
      setRules(d.rules ?? []);
      setLogs(d.verificationLogs ?? []);
      setCourses(d.courses ?? []);
      setBadges(d.badges ?? []);
      setInstitutionName(d.institutionName ?? 'Institution');
      setPrimaryColor(d.primaryColor ?? '#172B4D');
      if (d.summary) setSummary(d.summary);
      if ((d.courses ?? []).length > 0 && !bulkCourseId) {
        setBulkCourseId(d.courses[0].id);
      }
    } catch {
      setError('Failed to connect to certificates API');
    } finally {
      setLoading(false);
    }
  }, [bulkCourseId]);

  React.useEffect(() => {
    load();
  }, [load]);

  const postAction = async (payload: Record<string, unknown>, successMsg: string) => {
    const res = await fetch('/api/v1/certificates', {
      method: 'POST',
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

  const selectTemplateForEdit = (t: CertTemplate) => {
    setEditingTplId(t.id);
    setTplName(t.name);
    setTplTitle(t.titleText);
    setTplSubtitle(t.subtitleText);
    setTplBody(t.bodyTemplate);
    setTplSignatoryName(t.signatoryName);
    setTplSignatoryTitle(t.signatoryTitle);
    setTplSealText(t.sealText);
    setTplAccent(t.accentColor);
    setTplOrientation((t.orientation as 'landscape' | 'portrait') || 'landscape');
    setTplPageSize((t.pageSize as 'A4' | 'LETTER') || 'A4');
  };

  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editingTplId) {
      await postAction(
        {
          action: 'update_template',
          templateId: editingTplId,
          name: tplName,
          titleText: tplTitle,
          subtitleText: tplSubtitle,
          bodyTemplate: tplBody,
          signatoryName: tplSignatoryName,
          signatoryTitle: tplSignatoryTitle,
          sealText: tplSealText,
          accentColor: tplAccent,
          orientation: tplOrientation,
          pageSize: tplPageSize,
        },
        'Template updated',
      );
    } else {
      await postAction(
        {
          action: 'create_template',
          name: tplName,
          titleText: tplTitle,
          subtitleText: tplSubtitle,
          bodyTemplate: tplBody,
          signatoryName: tplSignatoryName,
          signatoryTitle: tplSignatoryTitle,
          sealText: tplSealText,
          accentColor: tplAccent,
          orientation: tplOrientation,
          pageSize: tplPageSize,
        },
        'Template created',
      );
    }
  };

  if (error) return <ErrorState description={error} onRetry={load} />;
  if (loading) return <PageSkeleton />;

  const filteredIssued = issued.filter(
    (c) =>
      !searchQuery ||
      c.recipientName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.courseTitle.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.verificationCode.toLowerCase().includes(searchQuery.toLowerCase()),
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Certificate Management Studio"
        description="Design print-ready PDF credential templates, automate completion issuance rules, manage issued credentials, and audit public verifications."
      />

      <Tabs defaultValue="overview">
        <TabsList>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="studio">Template Studio ({templates.length})</TabsTrigger>
          <TabsTrigger value="issued">Issued Certificates ({issued.length})</TabsTrigger>
          <TabsTrigger value="rules">Issuance Rules ({rules.length})</TabsTrigger>
          <TabsTrigger value="logs">Verification Logs ({logs.length})</TabsTrigger>
          <TabsTrigger value="settings">Settings &amp; Badges</TabsTrigger>
        </TabsList>

        {/* TAB 1: OVERVIEW */}
        <TabsContent value="overview">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Total Issued" value={summary.totalIssued} icon={<Award className="h-4 w-4" />} />
            <StatCard label="Active Credentials" value={summary.activeCount} icon={<CheckCircle2 className="h-4 w-4" />} />
            <StatCard label="Revoked / Expired" value={summary.revokedCount + summary.expiredCount} icon={<XCircle className="h-4 w-4" />} />
            <StatCard label="Verification Checks" value={summary.verificationChecksCount} icon={<ShieldCheck className="h-4 w-4" />} />
          </div>
          <Card className="mt-6">
            <CardHeader>
              <CardTitle>Recent Issued Credentials</CardTitle>
            </CardHeader>
            <CardContent>
              {issued.length === 0 ? (
                <EmptyState
                  title="No certificates issued yet"
                  description="Issued certificates appear automatically when learners finish eligible courses or when bulk-issued."
                />
              ) : (
                <div className="divide-y divide-[var(--acedra-border)] text-xs">
                  {issued.slice(0, 6).map((c) => (
                    <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                      <div>
                        <span className="font-semibold text-[var(--acedra-text-primary)]">{c.recipientName}</span>
                        <span className="mx-2 text-[var(--acedra-text-muted)]">·</span>
                        <span>{c.courseTitle}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <code className="text-[11px]">{c.verificationCode}</code>
                        <Badge variant={c.status === 'active' ? 'success' : 'error'}>{c.status}</Badge>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 2: TEMPLATE STUDIO */}
        <TabsContent value="studio">
          <div className="grid gap-6 lg:grid-cols-12">
            <Card className="lg:col-span-5">
              <CardHeader>
                <CardTitle className="flex items-center justify-between">
                  <span>{editingTplId ? 'Edit Template' : 'Create Template'}</span>
                  {editingTplId ? (
                    <Button size="sm" variant="ghost" onClick={() => setEditingTplId('')}>
                      New Template
                    </Button>
                  ) : null}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleSaveTemplate} className="space-y-3">
                  <FormField label="Template Name" required>
                    <Input value={tplName} onChange={(e) => setTplName(e.target.value)} />
                  </FormField>
                  <FormField label="Heading Title" required>
                    <Input value={tplTitle} onChange={(e) => setTplTitle(e.target.value)} />
                  </FormField>
                  <FormField label="Subtitle Line">
                    <Input value={tplSubtitle} onChange={(e) => setTplSubtitle(e.target.value)} />
                  </FormField>
                  <FormField label="Body Text" hint="Supports {{courseTitle}}, {{studentName}}, {{issuedDate}}">
                    <Textarea rows={3} value={tplBody} onChange={(e) => setTplBody(e.target.value)} />
                  </FormField>
                  <div className="grid grid-cols-2 gap-3">
                    <FormField label="Signatory Name" required>
                      <Input value={tplSignatoryName} onChange={(e) => setTplSignatoryName(e.target.value)} />
                    </FormField>
                    <FormField label="Signatory Title" required>
                      <Input value={tplSignatoryTitle} onChange={(e) => setTplSignatoryTitle(e.target.value)} />
                    </FormField>
                  </div>
                  <div className="grid grid-cols-3 gap-3">
                    <FormField label="Page Size">
                      <Select value={tplPageSize} onChange={(e) => setTplPageSize(e.target.value as 'A4' | 'LETTER')}>
                        <option value="A4">A4</option>
                        <option value="LETTER">Letter</option>
                      </Select>
                    </FormField>
                    <FormField label="Orientation">
                      <Select value={tplOrientation} onChange={(e) => setTplOrientation(e.target.value as 'landscape' | 'portrait')}>
                        <option value="landscape">Landscape</option>
                        <option value="portrait">Portrait</option>
                      </Select>
                    </FormField>
                    <FormField label="Accent Color">
                      <input
                        type="color"
                        value={tplAccent}
                        onChange={(e) => setTplAccent(e.target.value)}
                        className="h-9 w-full cursor-pointer rounded border border-[var(--acedra-border)]"
                      />
                    </FormField>
                  </div>
                  <FormField label="Seal Badge Text">
                    <Input value={tplSealText} onChange={(e) => setTplSealText(e.target.value)} />
                  </FormField>
                  <div className="flex flex-wrap gap-2 pt-2">
                    <Button type="submit">{editingTplId ? 'Update Template' : 'Save Template'}</Button>
                    <a
                      href={`/api/v1/certificates/preview/pdf${editingTplId ? `?templateId=${editingTplId}` : ''}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <Button type="button" variant="secondary">
                        <Download className="mr-1 h-3.5 w-3.5" />
                        Download Sample PDF
                      </Button>
                    </a>
                  </div>
                </form>

                <div className="mt-6 border-t border-[var(--acedra-border)] pt-4">
                  <p className="mb-2 text-xs font-semibold text-[var(--acedra-text-secondary)]">Saved Templates</p>
                  <div className="space-y-2">
                    {templates.map((t) => (
                      <div key={t.id} className="flex items-center justify-between rounded border border-[var(--acedra-border)] p-2.5 text-xs">
                        <button type="button" className="text-left font-medium hover:underline" onClick={() => selectTemplateForEdit(t)}>
                          {t.name} ({t.pageSize} {t.orientation})
                        </button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => postAction({ action: 'delete_template', templateId: t.id }, 'Template archived')}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    ))}
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Live Studio Canvas Preview */}
            <Card className="lg:col-span-7">
              <CardHeader>
                <CardTitle>Live Certificate Studio Preview ({tplPageSize} · {tplOrientation})</CardTitle>
              </CardHeader>
              <CardContent>
                <div
                  className="mx-auto rounded-md bg-white p-6 shadow-md"
                  style={{
                    border: `6px solid ${primaryColor}`,
                    outline: `2px solid ${tplAccent}`,
                    outlineOffset: '-14px',
                    maxWidth: tplOrientation === 'portrait' ? 460 : '100%',
                  }}
                >
                  <div className="rounded px-4 py-2 text-center text-xs font-semibold tracking-widest text-white" style={{ backgroundColor: primaryColor }}>
                    {institutionName.toUpperCase()}
                  </div>
                  <div className="my-6 text-center space-y-3">
                    <h2 className="text-2xl font-bold" style={{ color: primaryColor }}>
                      {tplTitle}
                    </h2>
                    <p className="text-xs text-slate-500">{tplSubtitle}</p>
                    <p className="text-2xl font-semibold" style={{ color: tplAccent }}>
                      Recipient Name
                    </p>
                    <div className="mx-auto h-px w-1/2" style={{ backgroundColor: tplAccent }} />
                    <p className="mx-auto max-w-md text-xs text-slate-600">
                      {tplBody
                        .replace('{{courseTitle}}', 'Course Title')
                        .replace('{{issuedDate}}', new Date().toISOString().slice(0, 10))}
                    </p>
                  </div>
                  <div className="mt-8 flex items-end justify-between border-t border-slate-200 pt-4 text-xs">
                    <div>
                      <p className="font-semibold text-slate-900">{tplSignatoryName}</p>
                      <p className="text-[11px] text-slate-500">{tplSignatoryTitle}</p>
                    </div>
                    <div className="rounded border px-3 py-1.5 text-center text-[10px] font-bold" style={{ borderColor: tplAccent, color: primaryColor }}>
                      {tplSealText}
                    </div>
                    <div className="text-right font-mono text-[10px] text-slate-500">
                      ID: ACD-PREVIEW
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* TAB 3: ISSUED CERTIFICATES */}
        <TabsContent value="issued">
          <div className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle>Bulk Issue to Course Graduates</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-wrap items-end gap-3">
                <FormField label="Course">
                  <Select value={bulkCourseId} onChange={(e) => setBulkCourseId(e.target.value)} className="w-64">
                    {courses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.code} — {c.title}
                      </option>
                    ))}
                  </Select>
                </FormField>
                <FormField label="Template">
                  <Select value={bulkTemplateId} onChange={(e) => setBulkTemplateId(e.target.value)} className="w-56">
                    <option value="">Default Active Template</option>
                    {templates.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </Select>
                </FormField>
                <Button
                  type="button"
                  disabled={!bulkCourseId}
                  onClick={() =>
                    postAction(
                      {
                        action: 'bulk_issue',
                        courseId: bulkCourseId,
                        templateId: bulkTemplateId || undefined,
                        completedOnly: true,
                      },
                      'Bulk certificate issuance executed',
                    )
                  }
                >
                  <Plus className="mr-1 h-4 w-4" />
                  Bulk Issue to Completed Learners
                </Button>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <CardTitle>Issued Credentials Registry</CardTitle>
                  <Input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter by learner, course, or code..."
                    className="w-64"
                  />
                </div>
              </CardHeader>
              <CardContent>
                {filteredIssued.length === 0 ? (
                  <EmptyState title="No matching certificates" description="Adjust your search or issue credentials above." />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[var(--acedra-border)] text-[var(--acedra-text-secondary)]">
                        <tr>
                          <th className="py-2 pr-3 font-medium">Recipient</th>
                          <th className="py-2 pr-3 font-medium">Course</th>
                          <th className="py-2 pr-3 font-medium">Verification ID</th>
                          <th className="py-2 pr-3 font-medium">Status</th>
                          <th className="py-2 pr-3 font-medium">Issued</th>
                          <th className="py-2 font-medium text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--acedra-border)]">
                        {filteredIssued.map((c) => (
                          <tr key={c.id}>
                            <td className="py-2.5 pr-3 font-medium">{c.recipientName}</td>
                            <td className="py-2.5 pr-3">{c.courseTitle}</td>
                            <td className="py-2.5 pr-3 font-mono text-[11px]">{c.verificationCode}</td>
                            <td className="py-2.5 pr-3">
                              <Badge variant={c.status === 'active' ? 'success' : 'error'}>{c.status}</Badge>
                            </td>
                            <td className="py-2.5 pr-3 text-[var(--acedra-text-secondary)]">
                              {new Date(c.issuedAt).toLocaleDateString()}
                            </td>
                            <td className="py-2.5 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                <a href={`/api/v1/certificates/${c.id}/pdf`} target="_blank" rel="noreferrer">
                                  <Button size="sm" variant="secondary">
                                    <FileText className="mr-1 h-3 w-3" />
                                    PDF
                                  </Button>
                                </a>
                                <a href={`/verify/${c.verificationCode}`} target="_blank" rel="noreferrer">
                                  <Button size="sm" variant="ghost">
                                    <ExternalLink className="h-3 w-3" />
                                  </Button>
                                </a>
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  onClick={() => postAction({ action: 'reissue', certificateId: c.id }, 'Certificate reissued')}
                                >
                                  <RefreshCw className="mr-1 h-3 w-3" />
                                  Reissue
                                </Button>
                                {c.status === 'active' ? (
                                  <Button
                                    size="sm"
                                    variant="danger"
                                    onClick={() =>
                                      postAction({ action: 'revoke', certificateId: c.id, reason: revokeReason }, 'Certificate revoked')
                                    }
                                  >
                                    Revoke
                                  </Button>
                                ) : null}
                              </div>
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

        {/* TAB 4: ISSUANCE RULES */}
        <TabsContent value="rules">
          <div className="grid gap-6 lg:grid-cols-12">
            <Card className="lg:col-span-5">
              <CardHeader>
                <CardTitle>Configure Automated Issuance Rule</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <FormField label="Scope Course (optional = Institution Default)">
                  <Select value={ruleCourseId} onChange={(e) => setRuleCourseId(e.target.value)}>
                    <option value="">All Eligible Courses (Default)</option>
                    {courses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.code} — {c.title}
                      </option>
                    ))}
                  </Select>
                </FormField>
                <FormField label="Certificate Template">
                  <Select value={ruleTemplateId} onChange={(e) => setRuleTemplateId(e.target.value)}>
                    <option value="">Primary Institution Template</option>
                    {templates.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </Select>
                </FormField>
                <div className="flex items-center justify-between py-1 text-xs">
                  <span>Auto-Issue Upon Completion</span>
                  <Switch aria-label="Auto-issue upon completion" checked={ruleAutoIssue} onCheckedChange={setRuleAutoIssue} />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <FormField label="Min Grade %">
                    <Input type="number" min={0} max={100} value={ruleMinGrade} onChange={(e) => setRuleMinGrade(Number(e.target.value))} />
                  </FormField>
                  <FormField label="Min Attendance %">
                    <Input type="number" min={0} max={100} value={ruleMinAtt} onChange={(e) => setRuleMinAtt(Number(e.target.value))} />
                  </FormField>
                </div>
                <FormField label="Expiry Days (Optional)">
                  <Input type="number" min={1} value={ruleExpiryDays} onChange={(e) => setRuleExpiryDays(e.target.value)} placeholder="Leave blank for lifetime" />
                </FormField>
                <Button
                  type="button"
                  onClick={() =>
                    postAction(
                      {
                        action: 'upsert_rule',
                        courseId: ruleCourseId || null,
                        templateId: ruleTemplateId || null,
                        autoIssue: ruleAutoIssue,
                        minGradePercent: ruleMinGrade,
                        minAttendancePercent: ruleMinAtt,
                        expiryDays: ruleExpiryDays ? Number(ruleExpiryDays) : null,
                      },
                      'Issuance rule saved',
                    )
                  }
                >
                  Save Issuance Rule
                </Button>
              </CardContent>
            </Card>

            <Card className="lg:col-span-7">
              <CardHeader>
                <CardTitle>Active Rules</CardTitle>
              </CardHeader>
              <CardContent>
                {rules.length === 0 ? (
                  <EmptyState
                    icon={<Sliders className="h-5 w-5" />}
                    title="No custom rules configured"
                    description="Certificate-eligible courses default to automatic issuance upon 100% completion."
                  />
                ) : (
                  <div className="divide-y divide-[var(--acedra-border)] text-xs">
                    {rules.map((r) => (
                      <div key={r.id} className="flex items-center justify-between py-3">
                        <div>
                          <p className="font-semibold">
                            {courses.find((c) => c.id === r.courseId)?.title ?? 'Institution-Wide Default Rule'}
                          </p>
                          <p className="text-[var(--acedra-text-secondary)]">
                            Auto-issue: {r.autoIssue ? 'Yes' : 'Manual'} · Min Grade: {r.minGradePercent}% · Min Attendance: {r.minAttendancePercent}%
                            {r.expiryDays ? ` · Expires in ${r.expiryDays} days` : ''}
                          </p>
                        </div>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => postAction({ action: 'delete_rule', ruleId: r.id }, 'Rule deleted')}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* TAB 5: VERIFICATION LOGS */}
        <TabsContent value="logs">
          <Card>
            <CardHeader>
              <CardTitle>Public Verification Audit Trail</CardTitle>
            </CardHeader>
            <CardContent>
              {logs.length === 0 ? (
                <EmptyState title="No verification lookups recorded yet" description="Requests to /verify/[code] appear here." />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[var(--acedra-border)] text-[var(--acedra-text-secondary)]">
                      <tr>
                        <th className="py-2 pr-3 font-medium">Verification Code</th>
                        <th className="py-2 pr-3 font-medium">Result</th>
                        <th className="py-2 pr-3 font-medium">Client IP</th>
                        <th className="py-2 font-medium">Checked At</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--acedra-border)]">
                      {logs.map((l) => (
                        <tr key={l.id}>
                          <td className="py-2 pr-3 font-mono">{l.verificationCode}</td>
                          <td className="py-2 pr-3">
                            <Badge variant={l.resultStatus === 'valid' ? 'success' : l.resultStatus === 'revoked' ? 'error' : 'warning'}>
                              {l.resultStatus}
                            </Badge>
                          </td>
                          <td className="py-2 pr-3 text-[var(--acedra-text-secondary)]">{l.ipAddress ?? '—'}</td>
                          <td className="py-2 text-[var(--acedra-text-secondary)]">{new Date(l.checkedAt).toLocaleString()}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 6: SETTINGS & BADGES */}
        <TabsContent value="settings">
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Default Revocation Reason &amp; Policy</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <FormField label="Default Revocation Reason Used for Quick Revoke">
                  <Input value={revokeReason} onChange={(e) => setRevokeReason(e.target.value)} />
                </FormField>
                <p className="text-[var(--acedra-text-secondary)]">
                  PDF rendering generates deterministic SHA-256 verification matrices embedding your institution&apos;s `/verify/[code]` URL.
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Achievement Badges ({badges.length})</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid gap-2">
                  <Input placeholder="Badge Name" value={badgeName} onChange={(e) => setBadgeName(e.target.value)} />
                  <Input placeholder="Description" value={badgeDesc} onChange={(e) => setBadgeDesc(e.target.value)} />
                  <Input placeholder="Criteria" value={badgeCriteria} onChange={(e) => setBadgeCriteria(e.target.value)} />
                  <Button
                    type="button"
                    size="sm"
                    disabled={!badgeName.trim() || !badgeDesc.trim()}
                    onClick={async () => {
                      const res = await postAction(
                        { action: 'create_badge', name: badgeName, description: badgeDesc, criteriaText: badgeCriteria || badgeDesc },
                        'Badge created',
                      );
                      if (res) {
                        setBadgeName('');
                        setBadgeDesc('');
                        setBadgeCriteria('');
                      }
                    }}
                  >
                    Create Open Badge Definition
                  </Button>
                </div>
                <div className="divide-y divide-[var(--acedra-border)] pt-2 text-xs">
                  {badges.map((b) => (
                    <div key={b.id} className="py-2">
                      <p className="font-semibold">{b.name}</p>
                      <p className="text-[var(--acedra-text-secondary)]">{b.description}</p>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
