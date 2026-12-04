'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  Building2,
  Check,
  ChevronLeft,
  ChevronRight,
  Globe,
  Layers,
  Lock,
  Mail,
  Palette,
  Rocket,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { PublicShell } from '@/components/layout/PublicShell';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, FormField, Input, Select, Switch } from '@/components/ui';
import { useToast } from '@/components/providers/ToastProvider';

export interface SetupModuleDef {
  key: string;
  name: string;
  category: string;
  description: string;
  isCore?: boolean;
  dependsOn: string[];
}

export interface SetupPresetDef {
  label: string;
  description: string;
  keys: string[];
}

const STEPS = [
  { id: 1, title: 'Deployment', icon: Building2 },
  { id: 2, title: 'Organization', icon: Globe },
  { id: 3, title: 'Administrator', icon: UserCheck },
  { id: 4, title: 'Modules', icon: Layers },
  { id: 5, title: 'Branding', icon: Palette },
  { id: 6, title: 'Email & SMTP', icon: Mail },
  { id: 7, title: 'Review', icon: Rocket },
];

const TIMEZONE_OPTIONS = [
  'UTC',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'America/Toronto',
  'America/Sao_Paulo',
  'America/Mexico_City',
  'Europe/London',
  'Europe/Dublin',
  'Europe/Paris',
  'Europe/Berlin',
  'Europe/Madrid',
  'Europe/Warsaw',
  'Africa/Cairo',
  'Africa/Lagos',
  'Africa/Johannesburg',
  'Africa/Nairobi',
  'Asia/Dubai',
  'Asia/Kolkata',
  'Asia/Dhaka',
  'Asia/Bangkok',
  'Asia/Singapore',
  'Asia/Shanghai',
  'Asia/Tokyo',
  'Asia/Seoul',
  'Australia/Sydney',
  'Pacific/Auckland',
];

const DRAFT_STORAGE_KEY = 'acedra_setup_wizard_draft_v3';

function slugify(s: string) {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 50);
}

function defaultHierarchyForType(orgType: string): 'university' | 'corporate' | 'coaching' | 'minimal' {
  if (orgType === 'university' || orgType === 'college') return 'university';
  if (orgType === 'company' || orgType === 'training_organization') return 'corporate';
  if (orgType === 'coaching_institute') return 'coaching';
  return 'minimal';
}

export function SetupWizardClient({
  initialMode,
  moduleCatalog,
  modulePresets,
}: {
  initialMode: 'single' | 'multi';
  moduleCatalog: SetupModuleDef[];
  modulePresets: Record<string, SetupPresetDef>;
}) {
  const router = useRouter();
  const { toast } = useToast();

  const [step, setStep] = React.useState(1);
  const [selectedPreset, setSelectedPreset] = React.useState<string>('full');

  // Step 1
  const [deploymentMode, setDeploymentMode] = React.useState<'single' | 'multi'>(initialMode);

  // Step 2
  const [institutionName, setInstitutionName] = React.useState('');
  const [shortName, setShortName] = React.useState('');
  const [legalName, setLegalName] = React.useState('');
  const [institutionSlug, setInstitutionSlug] = React.useState('');
  const [institutionType, setInstitutionType] = React.useState('organization');
  const [hierarchyPreset, setHierarchyPreset] = React.useState('minimal');
  const [hierarchyCustomized, setHierarchyCustomized] = React.useState(false);
  const [country, setCountry] = React.useState('');
  const [timezone, setTimezone] = React.useState('UTC');
  const [locale, setLocale] = React.useState('en-US');
  const [currency, setCurrency] = React.useState('USD');
  const [dateFormat, setDateFormat] = React.useState('MMM d, yyyy');
  const [websiteUrl, setWebsiteUrl] = React.useState('');
  const [officialEmail, setOfficialEmail] = React.useState('');
  const [contactInfo, setContactInfo] = React.useState('');

  // Step 3 (passwords are never persisted in localStorage)
  const [adminDisplayName, setAdminDisplayName] = React.useState('');
  const [adminEmail, setAdminEmail] = React.useState('');
  const [adminPassword, setAdminPassword] = React.useState('');
  const [adminPasswordConfirm, setAdminPasswordConfirm] = React.useState('');

  // Step 4
  const [selectedModules, setSelectedModules] = React.useState<string[]>(
    () => modulePresets.full?.keys ?? moduleCatalog.filter((m) => m.isCore).map((m) => m.key),
  );

  // Step 5
  const [primaryColor, setPrimaryColor] = React.useState('#172B4D');
  const [secondaryColor, setSecondaryColor] = React.useState('#315B91');
  const [accentColor, setAccentColor] = React.useState('#2563EB');
  const [backgroundColor, setBackgroundColor] = React.useState('#F7F8FA');
  const [fontFamily, setFontFamily] = React.useState('Inter, sans-serif');
  const [logoUrl, setLogoUrl] = React.useState('');
  const [darkLogoUrl, setDarkLogoUrl] = React.useState('');
  const [faviconUrl, setFaviconUrl] = React.useState('');
  const [loginTitle, setLoginTitle] = React.useState('');
  const [loginSubtitle, setLoginSubtitle] = React.useState('');
  const [homepageHeadline, setHomepageHeadline] = React.useState('');
  const [homepageSubtitle, setHomepageSubtitle] = React.useState('');

  // Step 6
  const [smtpEnabled, setSmtpEnabled] = React.useState(false);
  const [smtpHost, setSmtpHost] = React.useState('');
  const [smtpPort, setSmtpPort] = React.useState('587');
  const [smtpSecurityMode, setSmtpSecurityMode] = React.useState<'starttls' | 'tls' | 'none'>('starttls');
  const [smtpAuthMethod, setSmtpAuthMethod] = React.useState<'login' | 'plain' | 'cram-md5' | 'none'>('login');
  const [smtpUsername, setSmtpUsername] = React.useState('');
  const [smtpPassword, setSmtpPassword] = React.useState('');
  const [smtpSenderEmail, setSmtpSenderEmail] = React.useState('');
  const [smtpSenderName, setSmtpSenderName] = React.useState('');
  const [smtpReplyToEmail, setSmtpReplyToEmail] = React.useState('');
  const [smtpTesting, setSmtpTesting] = React.useState(false);
  const [smtpTestResult, setSmtpTestResult] = React.useState<{ ok: boolean; text: string } | null>(null);

  const [draftHydrated, setDraftHydrated] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState('');

  React.useEffect(() => {
    try {
      const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
      if (raw) {
        const draft = JSON.parse(raw);
        if (draft.step) setStep(Math.min(STEPS.length, Math.max(1, Number(draft.step))));
        if (draft.deploymentMode === 'single' || draft.deploymentMode === 'multi') {
          setDeploymentMode(draft.deploymentMode);
        }
        if (draft.institutionName) setInstitutionName(draft.institutionName);
        if (draft.shortName) setShortName(draft.shortName);
        if (draft.legalName) setLegalName(draft.legalName);
        if (draft.institutionSlug) setInstitutionSlug(draft.institutionSlug);
        if (draft.institutionType) setInstitutionType(draft.institutionType);
        if (draft.hierarchyPreset) setHierarchyPreset(draft.hierarchyPreset);
        if (typeof draft.hierarchyCustomized === 'boolean') setHierarchyCustomized(draft.hierarchyCustomized);
        if (draft.country) setCountry(draft.country);
        if (draft.timezone) setTimezone(draft.timezone);
        if (draft.locale) setLocale(draft.locale);
        if (draft.currency) setCurrency(draft.currency);
        if (draft.dateFormat) setDateFormat(draft.dateFormat);
        if (draft.websiteUrl) setWebsiteUrl(draft.websiteUrl);
        if (draft.officialEmail) setOfficialEmail(draft.officialEmail);
        if (draft.contactInfo) setContactInfo(draft.contactInfo);
        if (draft.adminDisplayName) setAdminDisplayName(draft.adminDisplayName);
        if (draft.adminEmail) setAdminEmail(draft.adminEmail);
        if (Array.isArray(draft.selectedModules) && draft.selectedModules.length > 0) {
          setSelectedModules(draft.selectedModules);
        }
        if (draft.primaryColor) setPrimaryColor(draft.primaryColor);
        if (draft.secondaryColor) setSecondaryColor(draft.secondaryColor);
        if (draft.accentColor) setAccentColor(draft.accentColor);
        if (draft.backgroundColor) setBackgroundColor(draft.backgroundColor);
        if (draft.fontFamily) setFontFamily(draft.fontFamily);
        if (draft.logoUrl) setLogoUrl(draft.logoUrl);
        if (draft.darkLogoUrl) setDarkLogoUrl(draft.darkLogoUrl);
        if (draft.faviconUrl) setFaviconUrl(draft.faviconUrl);
        if (draft.loginTitle) setLoginTitle(draft.loginTitle);
        if (draft.loginSubtitle) setLoginSubtitle(draft.loginSubtitle);
        if (draft.homepageHeadline) setHomepageHeadline(draft.homepageHeadline);
        if (draft.homepageSubtitle) setHomepageSubtitle(draft.homepageSubtitle);
      }
    } catch {
      // Ignore malformed draft
    } finally {
      setDraftHydrated(true);
    }
  }, []);

  React.useEffect(() => {
    if (!draftHydrated) return;
    try {
      localStorage.setItem(
        DRAFT_STORAGE_KEY,
        JSON.stringify({
          step,
          deploymentMode,
          institutionName,
          shortName,
          legalName,
          institutionSlug,
          institutionType,
          hierarchyPreset,
          hierarchyCustomized,
          country,
          timezone,
          locale,
          currency,
          dateFormat,
          websiteUrl,
          officialEmail,
          contactInfo,
          adminDisplayName,
          adminEmail,
          selectedModules,
          primaryColor,
          secondaryColor,
          accentColor,
          backgroundColor,
          fontFamily,
          logoUrl,
          darkLogoUrl,
          faviconUrl,
          loginTitle,
          loginSubtitle,
          homepageHeadline,
          homepageSubtitle,
        }),
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [
    draftHydrated,
    step,
    deploymentMode,
    institutionName,
    shortName,
    legalName,
    institutionSlug,
    institutionType,
    hierarchyPreset,
    hierarchyCustomized,
    country,
    timezone,
    locale,
    currency,
    dateFormat,
    websiteUrl,
    officialEmail,
    contactInfo,
    adminDisplayName,
    adminEmail,
    selectedModules,
    primaryColor,
    secondaryColor,
    accentColor,
    backgroundColor,
    fontFamily,
    logoUrl,
    darkLogoUrl,
    faviconUrl,
    loginTitle,
    loginSubtitle,
    homepageHeadline,
    homepageSubtitle,
  ]);

  const handleNameChange = (val: string) => {
    setInstitutionName(val);
    if (!institutionSlug || institutionSlug === slugify(institutionName)) {
      setInstitutionSlug(slugify(val));
    }
    if (!smtpSenderName || smtpSenderName === institutionName) {
      setSmtpSenderName(val);
    }
  };

  const handleOrgTypeChange = (nextType: string) => {
    setInstitutionType(nextType);
    if (!hierarchyCustomized) {
      setHierarchyPreset(defaultHierarchyForType(nextType));
    }
  };

  const passwordRules = [
    { label: 'At least 8 characters', ok: adminPassword.length >= 8 },
    { label: 'Uppercase letter', ok: /[A-Z]/.test(adminPassword) },
    { label: 'Lowercase letter', ok: /[a-z]/.test(adminPassword) },
    { label: 'Number', ok: /[0-9]/.test(adminPassword) },
    { label: 'Special character', ok: /[^A-Za-z0-9]/.test(adminPassword) },
  ];
  const passwordValid = passwordRules.every((r) => r.ok);

  const selectedSet = new Set(selectedModules);

  const applyPreset = (presetKey: string) => {
    const p = modulePresets[presetKey];
    if (!p) return;
    setSelectedPreset(presetKey);
    setSelectedModules(p.keys);
  };

  const toggleModule = (mod: SetupModuleDef, nextEnabled: boolean) => {
    if (mod.isCore) return;
    const next = new Set(selectedSet);
    if (nextEnabled) {
      next.add(mod.key);
      for (const dep of mod.dependsOn) {
        next.add(dep);
      }
    } else {
      next.delete(mod.key);
      for (const other of moduleCatalog) {
        if (other.dependsOn.includes(mod.key)) {
          next.delete(other.key);
        }
      }
    }
    setSelectedPreset('custom');
    setSelectedModules(Array.from(next));
  };

  const testSmtpConnection = async () => {
    setSmtpTesting(true);
    setSmtpTestResult(null);
    try {
      const res = await fetch('/api/v1/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'test_smtp',
          host: smtpHost,
          port: Number(smtpPort) || 587,
          securityMode: smtpSecurityMode,
          authMethod: smtpAuthMethod,
          username: smtpUsername,
          password: smtpPassword,
        }),
      });
      const d = await res.json();
      if (res.ok && d.verified) {
        setSmtpTestResult({ ok: true, text: d.message ?? 'SMTP connection verified.' });
      } else {
        setSmtpTestResult({ ok: false, text: d.error ?? 'SMTP verification failed.' });
      }
    } catch {
      setSmtpTestResult({ ok: false, text: 'Network error testing SMTP server.' });
    } finally {
      setSmtpTesting(false);
    }
  };

  const validateCurrentStep = (): string | null => {
    if (step === 2) {
      if (institutionName.trim().length < 2) return 'Please enter the organization name.';
      if (!/^[a-z0-9-]{2,60}$/.test(institutionSlug)) {
        return 'URL slug must be 2–60 lowercase letters, numbers, or hyphens.';
      }
      if (websiteUrl.trim()) {
        try {
          const parsed = new URL(websiteUrl.trim());
          if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
            return 'Website URL must use http:// or https://.';
          }
        } catch {
          return 'Please enter a valid website URL (e.g., https://your-organization.org).';
        }
      }
      if (officialEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(officialEmail.trim())) {
        return 'Please enter a valid organization contact email address.';
      }
    }
    if (step === 3) {
      if (adminDisplayName.trim().length < 2) return 'Please enter the administrator full name.';
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail.trim())) return 'Please enter a valid administrator email.';
      if (!passwordValid) return 'Administrator password does not satisfy all security requirements.';
      if (adminPassword !== adminPasswordConfirm) return 'Password confirmation does not match.';
    }
    if (step === 6 && smtpEnabled) {
      if (!smtpHost.trim()) return 'SMTP host is required when SMTP configuration is enabled.';
      if (!smtpSenderEmail.trim()) return 'Default sender email is required when SMTP is enabled.';
    }
    return null;
  };

  const goNext = () => {
    const err = validateCurrentStep();
    if (err) {
      setError(err);
      return;
    }
    setError('');
    setStep((s) => Math.min(STEPS.length, s + 1));
  };

  const handleLaunch = async () => {
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/v1/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deploymentMode,
          institutionName,
          shortName: shortName || undefined,
          legalName: legalName || undefined,
          institutionSlug,
          institutionType,
          country: country || undefined,
          timezone,
          locale,
          currency,
          dateFormat,
          websiteUrl: websiteUrl || undefined,
          officialEmail: officialEmail || undefined,
          contactInfo: contactInfo || undefined,
          hierarchyPreset,
          adminDisplayName,
          adminEmail,
          adminPassword,
          selectedModules,
          branding: {
            primaryColor,
            secondaryColor,
            accentColor,
            backgroundColor,
            fontFamily,
            logoUrl: logoUrl || undefined,
            darkLogoUrl: darkLogoUrl || undefined,
            faviconUrl: faviconUrl || undefined,
            loginTitle: loginTitle || undefined,
            loginSubtitle: loginSubtitle || undefined,
            homepageHeadline: homepageHeadline || undefined,
            homepageSubtitle: homepageSubtitle || undefined,
          },
          smtp: smtpEnabled
            ? {
                enabled: true,
                host: smtpHost,
                port: Number(smtpPort) || 587,
                securityMode: smtpSecurityMode,
                authMethod: smtpAuthMethod,
                username: smtpUsername,
                password: smtpPassword,
                senderEmail: smtpSenderEmail,
                senderName: smtpSenderName || institutionName,
                replyToEmail: smtpReplyToEmail || undefined,
              }
            : { enabled: false },
          installationChoice: 'clean',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'Installation failed');
        setLoading(false);
        return;
      }
      try {
        localStorage.removeItem(DRAFT_STORAGE_KEY);
      } catch {
        // Ignore
      }
      toast({
        title: 'Acedra initialized successfully',
        description: `${data.institution?.name ?? institutionName} is ready.`,
        variant: 'success',
      });
      router.push('/admin');
      router.refresh();
    } catch {
      setError('Network error while initializing installation.');
      setLoading(false);
    }
  };

  const categories = Array.from(new Set(moduleCatalog.map((m) => m.category)));

  return (
    <PublicShell>
      <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <Badge variant="primary">Guided Installation Wizard</Badge>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight text-[var(--acedra-text-primary)]">
              Welcome to Acedra
            </h1>
            <p className="mt-1 text-sm text-[var(--acedra-text-secondary)]">
              Configure your organization&apos;s identity, administrator account, modules, and branding to launch a clean LMS.
            </p>
          </div>
          <div className="text-xs text-[var(--acedra-text-muted)]">
            Step {step} of {STEPS.length}
          </div>
        </div>

        {/* Horizontal Step Indicator */}
        <nav aria-label="Setup steps" className="mb-6 grid grid-cols-4 gap-2 sm:grid-cols-7">
          {STEPS.map((s) => {
            const Icon = s.icon;
            const active = s.id === step;
            const completed = s.id < step;
            return (
              <button
                key={s.id}
                type="button"
                disabled={s.id > step}
                onClick={() => {
                  if (s.id < step) {
                    setError('');
                    setStep(s.id);
                  }
                }}
                className={`flex flex-col items-center gap-1 rounded-[var(--acedra-radius-md)] border px-2 py-2.5 text-center transition-colors ${
                  active
                    ? 'border-[var(--acedra-primary-interactive)] bg-[var(--acedra-primary-subtle)] text-[var(--acedra-primary-interactive)]'
                    : completed
                      ? 'border-[var(--acedra-border)] bg-[var(--acedra-surface)] text-[var(--acedra-text-primary)] hover:bg-[var(--acedra-surface-subtle)]'
                      : 'border-[var(--acedra-border)] bg-[var(--acedra-surface-subtle)] text-[var(--acedra-text-muted)] opacity-70 cursor-not-allowed'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span className="text-[11px] font-medium leading-tight">{s.title}</span>
              </button>
            );
          })}
        </nav>

        {error ? (
          <div
            role="alert"
            className="mb-4 flex items-center gap-2 rounded-[var(--acedra-radius-sm)] border border-[var(--acedra-danger)]/30 bg-[var(--acedra-danger-bg)] px-4 py-3 text-xs text-[var(--acedra-danger)]"
          >
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        ) : null}

        {/* STEP 1 */}
        {step === 1 ? (
          <Card>
            <CardHeader>
              <CardTitle>Step 1: Deployment Architecture</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm text-[var(--acedra-text-secondary)]">
                Choose the deployment model for this Acedra installation. This configures database tenancy isolation,
                routing, and portal access across the platform.
              </p>
              <div className="grid gap-4 md:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setDeploymentMode('single')}
                  className={`flex flex-col items-start gap-2 rounded-[var(--acedra-radius-md)] border p-5 text-left transition-all ${
                    deploymentMode === 'single'
                      ? 'border-[var(--acedra-primary-interactive)] bg-[var(--acedra-primary-subtle)] ring-2 ring-[var(--acedra-primary-interactive)]/20'
                      : 'border-[var(--acedra-border)] bg-[var(--acedra-surface)] hover:bg-[var(--acedra-surface-subtle)]'
                  }`}
                >
                  <div className="flex w-full items-center justify-between">
                    <span className="text-sm font-semibold text-[var(--acedra-text-primary)]">
                      Option A — Single Organization
                    </span>
                    <Badge variant={deploymentMode === 'single' ? 'primary' : 'neutral'}>Recommended</Badge>
                  </div>
                  <p className="text-xs text-[var(--acedra-text-secondary)]">
                    For a university, college, school, coaching institute, company, or training provider operating its own
                    dedicated LMS installation.
                  </p>
                  <ul className="mt-1 space-y-1 text-xs text-[var(--acedra-text-muted)]">
                    <li>• Dedicated organization scope &amp; custom domain</li>
                    <li>• Streamlined admin experience without multi-tenant overhead</li>
                    <li>• Disables cross-tenant creation &amp; platform operator portal</li>
                  </ul>
                </button>

                <button
                  type="button"
                  onClick={() => setDeploymentMode('multi')}
                  className={`flex flex-col items-start gap-2 rounded-[var(--acedra-radius-md)] border p-5 text-left transition-all ${
                    deploymentMode === 'multi'
                      ? 'border-[var(--acedra-primary-interactive)] bg-[var(--acedra-primary-subtle)] ring-2 ring-[var(--acedra-primary-interactive)]/20'
                      : 'border-[var(--acedra-border)] bg-[var(--acedra-surface)] hover:bg-[var(--acedra-surface-subtle)]'
                  }`}
                >
                  <div className="flex w-full items-center justify-between">
                    <span className="text-sm font-semibold text-[var(--acedra-text-primary)]">
                      Option B — Multi-Organization Platform
                    </span>
                    <Badge variant={deploymentMode === 'multi' ? 'primary' : 'neutral'}>Platform Operator</Badge>
                  </div>
                  <p className="text-xs text-[var(--acedra-text-secondary)]">
                    For operators managing multiple independent organizations or departments with strict isolation through
                    one shared deployment.
                  </p>
                  <ul className="mt-1 space-y-1 text-xs text-[var(--acedra-text-muted)]">
                    <li>• Strictly tenant-isolated database rows, RBAC, email, and branding</li>
                    <li>• Enables the Global Platform Operator Console (`/platform`)</li>
                    <li>• Supports domain/slug tenant provisioning &amp; governance</li>
                  </ul>
                </button>
              </div>
            </CardContent>
          </Card>
        ) : null}

        {/* STEP 2 */}
        {step === 2 ? (
          <Card>
            <CardHeader>
              <CardTitle>Step 2: Organization Identity &amp; Localization</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label="Organization Name" htmlFor="setup-org-name" required>
                  <Input
                    id="setup-org-name"
                    value={institutionName}
                    onChange={(e) => handleNameChange(e.target.value)}
                    placeholder="Enter your organization name"
                  />
                </FormField>
                <FormField label="Short Name" htmlFor="setup-short-name">
                  <Input
                    id="setup-short-name"
                    value={shortName}
                    onChange={(e) => setShortName(e.target.value)}
                    placeholder="Abbreviated display name"
                  />
                </FormField>
                <FormField label="Legal Name" htmlFor="setup-legal-name">
                  <Input
                    id="setup-legal-name"
                    value={legalName}
                    onChange={(e) => setLegalName(e.target.value)}
                    placeholder="Registered organization entity name"
                  />
                </FormField>
                <FormField label="URL Slug" htmlFor="setup-org-slug" hint="Lowercase letters, numbers, and hyphens" required>
                  <Input
                    id="setup-org-slug"
                    value={institutionSlug}
                    onChange={(e) => setInstitutionSlug(slugify(e.target.value))}
                    placeholder="your-organization"
                  />
                </FormField>
                <FormField label="Organization Type" htmlFor="setup-org-type">
                  <Select id="setup-org-type" value={institutionType} onChange={(e) => handleOrgTypeChange(e.target.value)}>
                    <option value="organization">Independent Educational Organization</option>
                    <option value="university">University / Higher Education</option>
                    <option value="college">College / Polytechnic</option>
                    <option value="school">School (K-12)</option>
                    <option value="coaching_institute">Coaching / Test Prep Institute</option>
                    <option value="company">Corporate Training / L&amp;D</option>
                    <option value="training_organization">Professional Training Provider</option>
                  </Select>
                </FormField>
                <FormField label="Organization Structure Template" htmlFor="setup-hierarchy">
                  <Select
                    id="setup-hierarchy"
                    value={hierarchyPreset}
                    onChange={(e) => {
                      setHierarchyCustomized(true);
                      setHierarchyPreset(e.target.value);
                    }}
                  >
                    <option value="minimal">Single Unit (Direct Course Hosting)</option>
                    <option value="corporate">Corporate (Division → Department)</option>
                    <option value="coaching">Coaching Institute (Center → Subject Area)</option>
                    <option value="university">University (Campus → Faculty → Department)</option>
                  </Select>
                </FormField>
                <FormField label="Country / Region" htmlFor="setup-country">
                  <Input id="setup-country" value={country} onChange={(e) => setCountry(e.target.value)} placeholder="e.g., United States" />
                </FormField>
                <FormField label="Primary Timezone" htmlFor="setup-timezone">
                  <Select id="setup-timezone" value={timezone} onChange={(e) => setTimezone(e.target.value)}>
                    {TIMEZONE_OPTIONS.map((tz) => (
                      <option key={tz} value={tz}>
                        {tz}
                      </option>
                    ))}
                  </Select>
                </FormField>
                <FormField label="Preferred Language / Locale" htmlFor="setup-locale">
                  <Select id="setup-locale" value={locale} onChange={(e) => setLocale(e.target.value)}>
                    <option value="en-US">English (en-US)</option>
                    <option value="en-GB">English (en-GB)</option>
                    <option value="es-ES">Español (es-ES)</option>
                    <option value="fr-FR">Français (fr-FR)</option>
                    <option value="de-DE">Deutsch (de-DE)</option>
                    <option value="pt-BR">Português (pt-BR)</option>
                    <option value="hi-IN">हिन्दी (hi-IN)</option>
                    <option value="ar-AE">العربية (ar-AE)</option>
                    <option value="ja-JP">日本語 (ja-JP)</option>
                    <option value="zh-CN">中文 (zh-CN)</option>
                  </Select>
                </FormField>
                <FormField label="Currency &amp; Date Format">
                  <div className="grid grid-cols-2 gap-2">
                    <Select aria-label="Currency" value={currency} onChange={(e) => setCurrency(e.target.value)}>
                      <option value="USD">USD ($)</option>
                      <option value="EUR">EUR (€)</option>
                      <option value="GBP">GBP (£)</option>
                      <option value="INR">INR (₹)</option>
                      <option value="CAD">CAD ($)</option>
                      <option value="AUD">AUD ($)</option>
                      <option value="SGD">SGD ($)</option>
                      <option value="JPY">JPY (¥)</option>
                      <option value="AED">AED (د.إ)</option>
                      <option value="BRL">BRL (R$)</option>
                    </Select>
                    <Select aria-label="Date Format" value={dateFormat} onChange={(e) => setDateFormat(e.target.value)}>
                      <option value="MMM d, yyyy">MMM d, yyyy</option>
                      <option value="dd/MM/yyyy">dd/MM/yyyy</option>
                      <option value="MM/dd/yyyy">MM/dd/yyyy</option>
                      <option value="yyyy-MM-dd">yyyy-MM-dd</option>
                    </Select>
                  </div>
                </FormField>
                <FormField label="Official Website" htmlFor="setup-website">
                  <Input id="setup-website" value={websiteUrl} onChange={(e) => setWebsiteUrl(e.target.value)} placeholder="https://your-organization.org" />
                </FormField>
                <FormField label="Official Contact Email" htmlFor="setup-contact-email">
                  <Input id="setup-contact-email" type="email" value={officialEmail} onChange={(e) => setOfficialEmail(e.target.value)} placeholder="contact@your-organization.org" />
                </FormField>
              </div>
              <FormField label="Contact Address / Support Info" htmlFor="setup-contact-info">
                <Input id="setup-contact-info" value={contactInfo} onChange={(e) => setContactInfo(e.target.value)} placeholder="Office address or learner support hours" />
              </FormField>
            </CardContent>
          </Card>
        ) : null}

        {/* STEP 3 */}
        {step === 3 ? (
          <Card>
            <CardHeader>
              <CardTitle>Step 3: Primary Administrator Account</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-xs text-[var(--acedra-text-secondary)]">
                This account receives full Organization Owner privileges
                {deploymentMode === 'multi' ? ' plus Global Platform Super Administrator permissions' : ''}.
              </p>
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label="Administrator Full Name" htmlFor="setup-admin-name" required>
                  <Input id="setup-admin-name" value={adminDisplayName} onChange={(e) => setAdminDisplayName(e.target.value)} placeholder="Full Name" />
                </FormField>
                <FormField label="Administrator Email" htmlFor="setup-admin-email" required>
                  <Input id="setup-admin-email" type="email" value={adminEmail} onChange={(e) => setAdminEmail(e.target.value)} placeholder="admin@your-organization.org" />
                </FormField>
                <FormField label="Password" htmlFor="setup-admin-pw" required>
                  <Input id="setup-admin-pw" type="password" value={adminPassword} onChange={(e) => setAdminPassword(e.target.value)} />
                </FormField>
                <FormField label="Confirm Password" htmlFor="setup-admin-pw-confirm" required>
                  <Input id="setup-admin-pw-confirm" type="password" value={adminPasswordConfirm} onChange={(e) => setAdminPasswordConfirm(e.target.value)} />
                </FormField>
              </div>
              <div className="rounded-[var(--acedra-radius-md)] border border-[var(--acedra-border)] bg-[var(--acedra-surface-subtle)] p-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--acedra-text-primary)]">
                  <Lock className="h-3.5 w-3.5" />
                  Password Security Checklist
                </div>
                <div className="mt-2 grid gap-1.5 sm:grid-cols-3">
                  {passwordRules.map((rule) => (
                    <div
                      key={rule.label}
                      className={`flex items-center gap-1.5 text-xs ${
                        rule.ok ? 'text-[var(--acedra-success)]' : 'text-[var(--acedra-text-muted)]'
                      }`}
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>{rule.label}</span>
                    </div>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>
        ) : null}

        {/* STEP 4 */}
        {step === 4 ? (
          <Card>
            <CardHeader>
              <CardTitle>Step 4: Feature &amp; Module Selection</CardTitle>
            </CardHeader>
            <CardContent className="space-y-5">
              <div>
                <p className="mb-2 text-xs font-medium text-[var(--acedra-text-secondary)]">
                  Quick Presets ({selectedModules.length} of {moduleCatalog.length} modules enabled). You can change modules later in Admin → Modules.
                </p>
                <div className="flex flex-wrap gap-2">
                  {Object.entries(modulePresets).map(([key, p]) => (
                    <Button
                      key={key}
                      type="button"
                      size="sm"
                      variant={selectedPreset === key ? 'primary' : 'secondary'}
                      onClick={() => applyPreset(key)}
                    >
                      {p.label}
                    </Button>
                  ))}
                </div>
              </div>

              <div className="space-y-4">
                {categories.map((cat) => {
                  const items = moduleCatalog.filter((m) => m.category === cat);
                  return (
                    <div key={cat} className="rounded-[var(--acedra-radius-md)] border border-[var(--acedra-border)] p-4">
                      <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-[var(--acedra-text-secondary)]">
                        {cat}
                      </h3>
                      <div className="grid gap-3 sm:grid-cols-2">
                        {items.map((mod) => {
                          const enabled = mod.isCore || selectedSet.has(mod.key);
                          return (
                            <div
                              key={mod.key}
                              className="flex items-start justify-between gap-3 rounded-[var(--acedra-radius-sm)] border border-[var(--acedra-border)] bg-[var(--acedra-surface-subtle)]/50 p-3"
                            >
                              <div>
                                <div className="flex items-center gap-1.5">
                                  <span className="text-xs font-semibold text-[var(--acedra-text-primary)]">{mod.name}</span>
                                  {mod.isCore ? <Badge variant="neutral">Core</Badge> : null}
                                </div>
                                <p className="mt-0.5 text-[11px] text-[var(--acedra-text-secondary)]">{mod.description}</p>
                                {mod.dependsOn.length > 0 ? (
                                  <p className="mt-1 text-[10px] text-[var(--acedra-text-muted)]">
                                    Requires: {mod.dependsOn.join(', ')}
                                  </p>
                                ) : null}
                              </div>
                              <Switch
                                aria-label={`Enable ${mod.name}`}
                                checked={enabled}
                                disabled={mod.isCore}
                                onCheckedChange={(checked) => toggleModule(mod, checked)}
                              />
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        ) : null}

        {/* STEP 5 */}
        {step === 5 ? (
          <div className="grid gap-6 lg:grid-cols-12">
            <Card className="lg:col-span-7">
              <CardHeader>
                <CardTitle>Step 5: Branding &amp; Appearance</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <FormField label="Primary Brand Color">
                    <div className="flex items-center gap-2">
                      <input type="color" aria-label="Primary Brand Color Picker" value={primaryColor} onChange={(e) => setPrimaryColor(e.target.value)} className="h-9 w-12 cursor-pointer rounded border border-[var(--acedra-border)]" />
                      <Input value={primaryColor} onChange={(e) => setPrimaryColor(e.target.value)} />
                    </div>
                  </FormField>
                  <FormField label="Secondary Color">
                    <div className="flex items-center gap-2">
                      <input type="color" aria-label="Secondary Color Picker" value={secondaryColor} onChange={(e) => setSecondaryColor(e.target.value)} className="h-9 w-12 cursor-pointer rounded border border-[var(--acedra-border)]" />
                      <Input value={secondaryColor} onChange={(e) => setSecondaryColor(e.target.value)} />
                    </div>
                  </FormField>
                  <FormField label="Accent Color">
                    <div className="flex items-center gap-2">
                      <input type="color" aria-label="Accent Color Picker" value={accentColor} onChange={(e) => setAccentColor(e.target.value)} className="h-9 w-12 cursor-pointer rounded border border-[var(--acedra-border)]" />
                      <Input value={accentColor} onChange={(e) => setAccentColor(e.target.value)} />
                    </div>
                  </FormField>
                  <FormField label="Surface Background">
                    <div className="flex items-center gap-2">
                      <input type="color" aria-label="Surface Background Picker" value={backgroundColor} onChange={(e) => setBackgroundColor(e.target.value)} className="h-9 w-12 cursor-pointer rounded border border-[var(--acedra-border)]" />
                      <Input value={backgroundColor} onChange={(e) => setBackgroundColor(e.target.value)} />
                    </div>
                  </FormField>
                </div>
                <FormField label="Typography Font Family" htmlFor="setup-font">
                  <Select id="setup-font" value={fontFamily} onChange={(e) => setFontFamily(e.target.value)}>
                    <option value="Inter, sans-serif">Inter (Default Sans)</option>
                    <option value="'Plus Jakarta Sans', Inter, sans-serif">Plus Jakarta Sans</option>
                    <option value="'IBM Plex Sans', sans-serif">IBM Plex Sans</option>
                    <option value="Georgia, serif">Georgia Serif</option>
                  </Select>
                </FormField>
                <div className="grid gap-3 sm:grid-cols-3">
                  <FormField label="Logo URL (Optional)" htmlFor="setup-logo-url">
                    <Input id="setup-logo-url" value={logoUrl} onChange={(e) => setLogoUrl(e.target.value)} placeholder="https://..." />
                  </FormField>
                  <FormField label="Dark Mode Logo URL (Optional)" htmlFor="setup-dark-logo-url">
                    <Input id="setup-dark-logo-url" value={darkLogoUrl} onChange={(e) => setDarkLogoUrl(e.target.value)} placeholder="https://..." />
                  </FormField>
                  <FormField label="Favicon URL (Optional)" htmlFor="setup-favicon-url">
                    <Input id="setup-favicon-url" value={faviconUrl} onChange={(e) => setFaviconUrl(e.target.value)} placeholder="https://..." />
                  </FormField>
                </div>
                <FormField label="Homepage Headline" htmlFor="setup-headline">
                  <Input id="setup-headline" value={homepageHeadline} onChange={(e) => setHomepageHeadline(e.target.value)} placeholder={`${institutionName || 'Your Organization'} Learning Portal`} />
                </FormField>
                <FormField label="Homepage Subtitle" htmlFor="setup-subtitle">
                  <Input id="setup-subtitle" value={homepageSubtitle} onChange={(e) => setHomepageSubtitle(e.target.value)} placeholder="Open-source learning infrastructure tailored to your organization." />
                </FormField>
                <FormField label="Login Page Title" htmlFor="setup-login-title">
                  <Input id="setup-login-title" value={loginTitle} onChange={(e) => setLoginTitle(e.target.value)} placeholder={`Sign in to ${institutionName || 'Your Organization'}`} />
                </FormField>
                <FormField label="Login Subtitle" htmlFor="setup-login-subtitle">
                  <Input id="setup-login-subtitle" value={loginSubtitle} onChange={(e) => setLoginSubtitle(e.target.value)} placeholder="Access courses, assessments, and certificates." />
                </FormField>
              </CardContent>
            </Card>

            <Card className="lg:col-span-5">
              <CardHeader>
                <CardTitle>Live Theme Preview</CardTitle>
              </CardHeader>
              <CardContent>
                <div
                  className="overflow-hidden rounded-[var(--acedra-radius-md)] border border-[var(--acedra-border)] p-4"
                  style={{ backgroundColor, fontFamily }}
                >
                  <div className="flex items-center justify-between rounded-md p-3 text-white" style={{ backgroundColor: primaryColor }}>
                    <div className="flex items-center gap-2">
                      {logoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={logoUrl} alt="Organization logo preview" className="h-6 w-6 rounded bg-white/90 object-contain p-0.5" />
                      ) : null}
                      <span className="text-sm font-semibold">{shortName || institutionName || 'Your Organization'}</span>
                    </div>
                    <span className="rounded px-2 py-0.5 text-[10px]" style={{ backgroundColor: accentColor }}>
                      Portal Preview
                    </span>
                  </div>
                  <div className="mt-4 rounded-md bg-white p-4 shadow-sm">
                    <h4 className="text-sm font-semibold text-slate-900">
                      {homepageHeadline || `${institutionName || 'Your Organization'} Learning Portal`}
                    </h4>
                    <p className="mt-1 text-xs text-slate-600">
                      {homepageSubtitle || 'Explore courses, track progress, and collaborate with instructors.'}
                    </p>
                    <div className="mt-3 flex gap-2">
                      <span className="rounded px-3 py-1.5 text-xs font-medium text-white" style={{ backgroundColor: accentColor }}>
                        Primary Action
                      </span>
                      <span className="rounded border px-3 py-1.5 text-xs font-medium" style={{ borderColor: secondaryColor, color: secondaryColor }}>
                        Secondary
                      </span>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        ) : null}

        {/* STEP 6 */}
        {step === 6 ? (
          <Card>
            <CardHeader>
              <CardTitle>Step 6: Email &amp; SMTP Configuration (Optional)</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center justify-between rounded-[var(--acedra-radius-md)] border border-[var(--acedra-border)] bg-[var(--acedra-surface-subtle)] p-4">
                <div>
                  <p className="text-sm font-semibold text-[var(--acedra-text-primary)]">Configure Outbound SMTP Server Now</p>
                  <p className="text-xs text-[var(--acedra-text-secondary)]">
                    You can skip this step and configure or update SMTP settings later in Admin → Settings → Email.
                  </p>
                </div>
                <Switch aria-label="Configure outbound SMTP server now" checked={smtpEnabled} onCheckedChange={setSmtpEnabled} />
              </div>

              {smtpEnabled ? (
                <div className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <FormField label="SMTP Host" htmlFor="setup-smtp-host" required>
                      <Input id="setup-smtp-host" value={smtpHost} onChange={(e) => setSmtpHost(e.target.value)} placeholder="smtp.your-provider.com" />
                    </FormField>
                    <FormField label="Port" htmlFor="setup-smtp-port">
                      <Input id="setup-smtp-port" type="number" value={smtpPort} onChange={(e) => setSmtpPort(e.target.value)} />
                    </FormField>
                    <FormField label="Security Protocol" htmlFor="setup-smtp-security">
                      <Select id="setup-smtp-security" value={smtpSecurityMode} onChange={(e) => setSmtpSecurityMode(e.target.value as 'starttls' | 'tls' | 'none')}>
                        <option value="starttls">STARTTLS (Recommended)</option>
                        <option value="tls">SSL / TLS (Port 465)</option>
                        <option value="none">None (Local Relay Only)</option>
                      </Select>
                    </FormField>
                    <FormField label="Authentication Method" htmlFor="setup-smtp-auth">
                      <Select id="setup-smtp-auth" value={smtpAuthMethod} onChange={(e) => setSmtpAuthMethod(e.target.value as 'login' | 'plain' | 'cram-md5' | 'none')}>
                        <option value="login">LOGIN</option>
                        <option value="plain">PLAIN</option>
                        <option value="cram-md5">CRAM-MD5</option>
                        <option value="none">None</option>
                      </Select>
                    </FormField>
                    <FormField label="SMTP Username" htmlFor="setup-smtp-user">
                      <Input id="setup-smtp-user" value={smtpUsername} onChange={(e) => setSmtpUsername(e.target.value)} />
                    </FormField>
                    <FormField label="SMTP Password" htmlFor="setup-smtp-pass">
                      <Input id="setup-smtp-pass" type="password" value={smtpPassword} onChange={(e) => setSmtpPassword(e.target.value)} />
                    </FormField>
                    <FormField label="Sender Email" htmlFor="setup-smtp-sender" required>
                      <Input id="setup-smtp-sender" type="email" value={smtpSenderEmail} onChange={(e) => setSmtpSenderEmail(e.target.value)} placeholder="noreply@your-organization.org" />
                    </FormField>
                    <FormField label="Sender Name" htmlFor="setup-smtp-sender-name">
                      <Input id="setup-smtp-sender-name" value={smtpSenderName} onChange={(e) => setSmtpSenderName(e.target.value)} placeholder={institutionName} />
                    </FormField>
                  </div>
                  <FormField label="Reply-To Email" htmlFor="setup-smtp-reply">
                    <Input id="setup-smtp-reply" type="email" value={smtpReplyToEmail} onChange={(e) => setSmtpReplyToEmail(e.target.value)} placeholder="support@your-organization.org" />
                  </FormField>
                  <div className="flex flex-wrap items-center gap-3">
                    <Button type="button" variant="secondary" loading={smtpTesting} onClick={testSmtpConnection}>
                      Test SMTP Connection
                    </Button>
                    {smtpTestResult ? (
                      <span className={`text-xs ${smtpTestResult.ok ? 'text-[var(--acedra-success)]' : 'text-[var(--acedra-danger)]'}`}>
                        {smtpTestResult.text}
                      </span>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </CardContent>
          </Card>
        ) : null}

        {/* STEP 7 */}
        {step === 7 ? (
          <Card>
            <CardHeader>
              <CardTitle>Step 7: Review &amp; Launch Installation</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-3 rounded-[var(--acedra-radius-md)] border border-[var(--acedra-border)] bg-[var(--acedra-surface-subtle)] p-4 text-xs sm:grid-cols-2">
                <div>
                  <span className="text-[var(--acedra-text-muted)]">Deployment Architecture:</span>
                  <p className="font-semibold text-[var(--acedra-text-primary)]">
                    {deploymentMode === 'single' ? 'Single Organization' : 'Multi-Organization Platform'}
                  </p>
                </div>
                <div>
                  <span className="text-[var(--acedra-text-muted)]">Organization &amp; Type:</span>
                  <p className="font-semibold text-[var(--acedra-text-primary)]">
                    {institutionName} ({institutionSlug}) · {institutionType.replace(/_/g, ' ')}
                  </p>
                </div>
                <div>
                  <span className="text-[var(--acedra-text-muted)]">Localization:</span>
                  <p className="font-semibold text-[var(--acedra-text-primary)]">
                    {country ? `${country} · ` : ''}{timezone} · {locale} · {currency} · {dateFormat}
                  </p>
                </div>
                <div>
                  <span className="text-[var(--acedra-text-muted)]">Primary Administrator:</span>
                  <p className="font-semibold text-[var(--acedra-text-primary)]">
                    {adminDisplayName} &lt;{adminEmail}&gt;
                  </p>
                </div>
                <div>
                  <span className="text-[var(--acedra-text-muted)]">Enabled Modules:</span>
                  <p className="font-semibold text-[var(--acedra-text-primary)]">
                    {selectedModules.length} of {moduleCatalog.length} modules enabled
                  </p>
                </div>
                <div>
                  <span className="text-[var(--acedra-text-muted)]">Branding Palette:</span>
                  <div className="mt-1 flex items-center gap-2">
                    <span className="inline-block h-3.5 w-3.5 rounded border border-[var(--acedra-border)]" style={{ backgroundColor: primaryColor }} title="Primary" />
                    <span className="inline-block h-3.5 w-3.5 rounded border border-[var(--acedra-border)]" style={{ backgroundColor: secondaryColor }} title="Secondary" />
                    <span className="inline-block h-3.5 w-3.5 rounded border border-[var(--acedra-border)]" style={{ backgroundColor: accentColor }} title="Accent" />
                    <span className="font-semibold text-[var(--acedra-text-primary)]">{fontFamily.split(',')[0]}</span>
                  </div>
                </div>
                <div>
                  <span className="text-[var(--acedra-text-muted)]">SMTP Email Delivery:</span>
                  <p className="font-semibold text-[var(--acedra-text-primary)]">
                    {smtpEnabled ? `${smtpHost}:${smtpPort} (${smtpSecurityMode})` : 'Deferred (Configure Later in Admin Settings)'}
                  </p>
                </div>
                <div>
                  <span className="text-[var(--acedra-text-muted)]">Initial Content State:</span>
                  <p className="font-semibold text-[var(--acedra-text-primary)]">
                    Clean Installation (zero sample courses or demo accounts)
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 text-xs text-[var(--acedra-text-secondary)]">
                <ShieldCheck className="h-4 w-4 text-[var(--acedra-success)]" />
                <span>
                  Database migrations, role templates, notification policies, and module settings will be initialized cleanly.
                </span>
              </div>
            </CardContent>
          </Card>
        ) : null}

        {/* Footer Controls */}
        <div className="mt-6 flex items-center justify-between">
          <Button
            type="button"
            variant="secondary"
            disabled={step === 1 || loading}
            onClick={() => {
              setError('');
              setStep((s) => Math.max(1, s - 1));
            }}
          >
            <ChevronLeft className="mr-1 h-4 w-4" />
            Previous
          </Button>

          {step < STEPS.length ? (
            <Button type="button" onClick={goNext}>
              Continue
              <ChevronRight className="ml-1 h-4 w-4" />
            </Button>
          ) : (
            <Button type="button" loading={loading} onClick={handleLaunch}>
              <Sparkles className="mr-1.5 h-4 w-4" />
              Launch Acedra Installation
            </Button>
          )}
        </div>
      </div>
    </PublicShell>
  );
}
