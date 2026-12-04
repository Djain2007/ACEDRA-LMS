'use client';

import * as React from 'react';
import { Palette, Upload } from 'lucide-react';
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
  Textarea,
} from '@/components/ui';
import { useTheme } from '@/components/providers/ThemeProvider';
import { useToast } from '@/components/providers/ToastProvider';
import { getAccessibleForeground, getContrastRatio } from '@/lib/color';

export default function AdminBrandingPage() {
  const { branding, setBranding } = useTheme();
  const { toast } = useToast();

  const [displayName, setDisplayName] = React.useState('');
  const [tagline, setTagline] = React.useState('');
  const [logoUrl, setLogoUrl] = React.useState('');
  const [darkLogoUrl, setDarkLogoUrl] = React.useState('');
  const [faviconUrl, setFaviconUrl] = React.useState('');
  const [primaryColor, setPrimaryColor] = React.useState('#172B4D');
  const [secondaryColor, setSecondaryColor] = React.useState('#315B91');
  const [accentColor, setAccentColor] = React.useState('#2563EB');
  const [backgroundColor, setBackgroundColor] = React.useState('#F7F8FA');
  const [fontFamily, setFontFamily] = React.useState('Inter, sans-serif');
  const [loginTitle, setLoginTitle] = React.useState('');
  const [loginSubtitle, setLoginSubtitle] = React.useState('');
  const [homepageHeadline, setHomepageHeadline] = React.useState('');
  const [homepageSubtitle, setHomepageSubtitle] = React.useState('');
  const [footerText, setFooterText] = React.useState('');
  const [customCss, setCustomCss] = React.useState('');
  const [loaded, setLoaded] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState('');

  React.useEffect(() => {
    fetch('/api/v1/branding')
      .then((r) => r.json())
      .then((d) => {
        const b = d.branding;
        if (b) {
          setDisplayName(b.displayName ?? '');
          setTagline(b.tagline ?? '');
          setLogoUrl(b.logoUrl ?? '');
          setDarkLogoUrl(b.darkLogoUrl ?? '');
          setFaviconUrl(b.faviconUrl ?? '');
          setPrimaryColor(b.primaryColor ?? '#172B4D');
          setSecondaryColor(b.secondaryColor ?? '#315B91');
          setAccentColor(b.accentColor ?? '#2563EB');
          setBackgroundColor(b.backgroundColor ?? '#F7F8FA');
          setFontFamily(b.fontFamily ?? 'Inter, sans-serif');
          setLoginTitle(b.loginTitle ?? '');
          setLoginSubtitle(b.loginSubtitle ?? '');
          setHomepageHeadline(b.homepageHeadline ?? '');
          setHomepageSubtitle(b.homepageSubtitle ?? '');
          setFooterText(b.footerText ?? '');
          setCustomCss(b.customCss ?? '');
        }
        setLoaded(true);
      })
      .catch(() => setError('Failed to load branding'));
  }, []);

  const uploadLogo = async (file: File, target: 'light' | 'dark') => {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('visibility', 'public');
    const res = await fetch('/api/v1/files', { method: 'POST', body: fd });
    const d = await res.json();
    if (res.ok) {
      if (target === 'light') setLogoUrl(d.file.url);
      else setDarkLogoUrl(d.file.url);
      toast({ title: 'Logo uploaded', variant: 'success' });
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const res = await fetch('/api/v1/branding', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        displayName,
        tagline: tagline || null,
        logoUrl: logoUrl || null,
        darkLogoUrl: darkLogoUrl || null,
        faviconUrl: faviconUrl || null,
        primaryColor,
        secondaryColor,
        accentColor,
        backgroundColor,
        fontFamily,
        loginTitle: loginTitle || null,
        loginSubtitle: loginSubtitle || null,
        homepageHeadline: homepageHeadline || null,
        homepageSubtitle: homepageSubtitle || null,
        footerText: footerText || null,
        customCss: customCss || null,
      }),
    });
    setSaving(false);
    if (res.ok) {
      setBranding({
        ...branding,
        institutionName: displayName,
        logoUrl: logoUrl || null,
        darkLogoUrl: darkLogoUrl || null,
        faviconUrl: faviconUrl || null,
        primaryColor,
        secondaryColor,
        accentColor,
        backgroundColor,
        fontFamily,
        loginTitle: loginTitle || undefined,
        loginSubtitle: loginSubtitle || undefined,
        footerText,
        customCss,
      });
      toast({ title: 'Branding published across application', variant: 'success' });
    } else {
      const d = await res.json();
      toast({ title: 'Save failed', description: d.error, variant: 'error' });
    }
  };

  if (error) return <ErrorState description={error} />;
  if (!loaded) return <PageSkeleton />;

  const fg = getAccessibleForeground(secondaryColor);
  const contrast = getContrastRatio(secondaryColor, fg);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Institution Branding Studio"
        description="Configure institutional identity, design tokens, logos, public messaging, and sanitized custom CSS with live preview."
      />

      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <form onSubmit={handleSave} className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Palette className="h-4 w-4 text-[var(--acedra-primary-interactive)]" />
                Identity & Logos
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label="Institution display name" required>
                  <Input value={displayName} onChange={(e) => setDisplayName(e.target.value)} required />
                </FormField>
                <FormField label="Tagline">
                  <Input value={tagline} onChange={(e) => setTagline(e.target.value)} />
                </FormField>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label="Light-mode Logo URL">
                  <div className="flex gap-2">
                    <Input value={logoUrl} onChange={(e) => setLogoUrl(e.target.value)} placeholder="/api/v1/files/..." />
                    <label className="inline-flex h-9 cursor-pointer items-center rounded border border-[var(--acedra-border)] px-2.5 text-xs hover:bg-[var(--acedra-surface-subtle)]">
                      <Upload className="h-3.5 w-3.5" />
                      <input type="file" className="hidden" accept="image/*" onChange={(e) => e.target.files?.[0] && uploadLogo(e.target.files[0], 'light')} />
                    </label>
                  </div>
                </FormField>
                <FormField label="Dark-mode Logo URL">
                  <div className="flex gap-2">
                    <Input value={darkLogoUrl} onChange={(e) => setDarkLogoUrl(e.target.value)} placeholder="/api/v1/files/..." />
                    <label className="inline-flex h-9 cursor-pointer items-center rounded border border-[var(--acedra-border)] px-2.5 text-xs hover:bg-[var(--acedra-surface-subtle)]">
                      <Upload className="h-3.5 w-3.5" />
                      <input type="file" className="hidden" accept="image/*" onChange={(e) => e.target.files?.[0] && uploadLogo(e.target.files[0], 'dark')} />
                    </label>
                  </div>
                </FormField>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label="Favicon URL">
                  <Input value={faviconUrl} onChange={(e) => setFaviconUrl(e.target.value)} placeholder="/api/v1/files/... or https://..." />
                </FormField>
                <FormField label="Font Family">
                  <Input value={fontFamily} onChange={(e) => setFontFamily(e.target.value)} placeholder="Inter, sans-serif" />
                </FormField>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Centralized Design Tokens</CardTitle>
              <Badge variant={contrast >= 4.5 ? 'success' : 'warning'}>
                Contrast: {contrast.toFixed(2)}:1 {contrast >= 4.5 ? '(WCAG AA Pass)' : '(Low Contrast)'}
              </Badge>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <FormField label="Primary Brand Color">
                <div className="flex gap-2">
                  <input type="color" value={primaryColor} onChange={(e) => setPrimaryColor(e.target.value)} className="h-9 w-11 rounded border cursor-pointer" />
                  <Input value={primaryColor} onChange={(e) => setPrimaryColor(e.target.value)} />
                </div>
              </FormField>
              <FormField label="Interactive Primary Color">
                <div className="flex gap-2">
                  <input type="color" value={secondaryColor} onChange={(e) => setSecondaryColor(e.target.value)} className="h-9 w-11 rounded border cursor-pointer" />
                  <Input value={secondaryColor} onChange={(e) => setSecondaryColor(e.target.value)} />
                </div>
              </FormField>
              <FormField label="Accent Color">
                <div className="flex gap-2">
                  <input type="color" value={accentColor} onChange={(e) => setAccentColor(e.target.value)} className="h-9 w-11 rounded border cursor-pointer" />
                  <Input value={accentColor} onChange={(e) => setAccentColor(e.target.value)} />
                </div>
              </FormField>
              <FormField label="Canvas Background">
                <div className="flex gap-2">
                  <input type="color" value={backgroundColor} onChange={(e) => setBackgroundColor(e.target.value)} className="h-9 w-11 rounded border cursor-pointer" />
                  <Input value={backgroundColor} onChange={(e) => setBackgroundColor(e.target.value)} />
                </div>
              </FormField>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Public Portal & Custom CSS</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label="Public Homepage Headline">
                  <Input value={homepageHeadline} onChange={(e) => setHomepageHeadline(e.target.value)} />
                </FormField>
                <FormField label="Public Homepage Subtitle">
                  <Input value={homepageSubtitle} onChange={(e) => setHomepageSubtitle(e.target.value)} />
                </FormField>
                <FormField label="Login Page Title">
                  <Input value={loginTitle} onChange={(e) => setLoginTitle(e.target.value)} />
                </FormField>
                <FormField label="Login Page Subtitle">
                  <Input value={loginSubtitle} onChange={(e) => setLoginSubtitle(e.target.value)} />
                </FormField>
              </div>
              <FormField label="Footer Text">
                <Input value={footerText} onChange={(e) => setFooterText(e.target.value)} />
              </FormField>
              <FormField label="Custom CSS (Sanitized)" hint="Dangerous directives (@import, javascript:, expression) are automatically stripped.">
                <Textarea rows={4} className="font-mono text-xs" value={customCss} onChange={(e) => setCustomCss(e.target.value)} />
              </FormField>
              <Button type="submit" loading={saving}>Publish Branding</Button>
            </CardContent>
          </Card>
        </form>

        {/* Live Preview Panel */}
        <div className="space-y-4">
          <Card>
            <CardHeader><CardTitle>Live Brand Preview</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <div
                className="rounded-[var(--acedra-radius-md)] border border-[var(--acedra-border)] p-4 space-y-3"
                style={{ backgroundColor }}
              >
                <div className="flex items-center gap-2.5 rounded bg-white p-2.5 border border-[#E5E9F0]">
                  {logoUrl ? (
                    <img src={logoUrl} alt="Logo preview" className="h-6 w-6 rounded object-contain" />
                  ) : (
                    <div
                      className="flex h-6 w-6 items-center justify-center rounded text-[10px] font-semibold text-white"
                      style={{ backgroundColor: primaryColor }}
                    >
                      {displayName.slice(0, 2).toUpperCase() || 'AC'}
                    </div>
                  )}
                  <span className="text-xs font-semibold text-[#202938]">{displayName || 'Institution'}</span>
                </div>

                <div className="rounded bg-white p-3 border border-[#E5E9F0] space-y-2">
                  <p className="text-xs font-semibold text-[#202938]">{homepageHeadline || 'Welcome to your learning workspace'}</p>
                  <p className="text-[11px] text-[#667085]">{tagline || 'Learning infrastructure, built for everyone.'}</p>
                  <button
                    type="button"
                    className="rounded px-3 py-1.5 text-xs font-medium"
                    style={{ backgroundColor: secondaryColor, color: fg }}
                  >
                    Primary Action
                  </button>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
