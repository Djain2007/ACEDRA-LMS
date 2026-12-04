import type { Metadata } from 'next';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import './globals.css';
import { ThemeProvider } from '@/components/providers/ThemeProvider';
import { ToastProvider } from '@/components/providers/ToastProvider';
import { TooltipProvider } from '@/components/ui/Tooltip';
import { getPublicPageContext } from '@/server/auth/page-context';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  try {
    const ctx = await getPublicPageContext();
    const displayName = ctx.institution?.branding.displayName;
    const tagline = ctx.institution?.branding.tagline;
    const faviconUrl = ctx.institution?.branding.faviconUrl;
    return {
      title: displayName ? `${displayName} — Acedra LMS` : 'Acedra LMS — Learning infrastructure, built for everyone.',
      description: tagline || 'Open-source, self-hostable, institution-independent Learning Management System.',
      ...(faviconUrl ? { icons: { icon: faviconUrl } } : {}),
    };
  } catch {
    return {
      title: 'Acedra LMS — Learning infrastructure, built for everyone.',
      description: 'Open-source, self-hostable, institution-independent Learning Management System.',
    };
  }
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getPublicPageContext().catch(() => ({
    initialized: false,
    institution: null,
    isAuthenticated: false,
    primaryPortal: 'learn' as const,
  }));

  const branding = ctx.institution?.branding;

  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <ThemeProvider
          initialBranding={
            branding
              ? {
                  institutionName: branding.displayName,
                  logoUrl: branding.logoUrl,
                  darkLogoUrl: branding.darkLogoUrl,
                  faviconUrl: branding.faviconUrl,
                  primaryColor: branding.primaryColor,
                  secondaryColor: branding.secondaryColor,
                  accentColor: branding.accentColor,
                  backgroundColor: branding.backgroundColor,
                  fontFamily: branding.fontFamily,
                  loginTitle: branding.loginTitle ?? undefined,
                  loginSubtitle: branding.loginSubtitle ?? undefined,
                  footerText: branding.footerText ?? undefined,
                  customCss: branding.customCss ?? undefined,
                }
              : undefined
          }
        >
          <ToastProvider>
            <TooltipProvider>{children}</TooltipProvider>
          </ToastProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
