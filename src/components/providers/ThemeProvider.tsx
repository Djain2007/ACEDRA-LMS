'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { buildBrandingCssVariables, sanitizeCustomCss } from '@/lib/color';

export type ThemeMode = 'light' | 'dark';

export interface InstitutionBrandingState {
  institutionName: string;
  logoUrl?: string | null;
  darkLogoUrl?: string | null;
  faviconUrl?: string | null;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  backgroundColor: string;
  fontFamily?: string;
  loginTitle?: string;
  loginSubtitle?: string;
  footerText?: string;
  customCss?: string;
}

interface ThemeContextValue {
  theme: ThemeMode;
  setTheme: (mode: ThemeMode) => void;
  toggleTheme: () => void;
  branding: InstitutionBrandingState;
  setBranding: (next: InstitutionBrandingState) => void;
}

const DEFAULT_BRANDING: InstitutionBrandingState = {
  institutionName: 'Acedra',
  primaryColor: '#172B4D',
  secondaryColor: '#315B91',
  accentColor: '#2563EB',
  backgroundColor: '#F7F8FA',
  fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  footerText: 'Learning infrastructure, built for everyone.',
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({
  children,
  initialBranding,
}: {
  children: React.ReactNode;
  initialBranding?: Partial<InstitutionBrandingState>;
}) {
  const [theme, setThemeState] = useState<ThemeMode>('light');
  const [branding, setBranding] = useState<InstitutionBrandingState>({
    ...DEFAULT_BRANDING,
    ...initialBranding,
  });

  useEffect(() => {
    const stored = typeof window !== 'undefined' ? window.localStorage.getItem('acedra-theme') : null;
    if (stored === 'dark' || stored === 'light') {
      setThemeState(stored);
      document.documentElement.setAttribute('data-theme', stored);
    } else if (
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-color-scheme: dark)').matches
    ) {
      setThemeState('dark');
      document.documentElement.setAttribute('data-theme', 'dark');
    }
  }, []);

  const setTheme = useCallback((mode: ThemeMode) => {
    setThemeState(mode);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('acedra-theme', mode);
      document.documentElement.setAttribute('data-theme', mode);
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => {
      const next: ThemeMode = prev === 'light' ? 'dark' : 'light';
      if (typeof window !== 'undefined') {
        window.localStorage.setItem('acedra-theme', next);
        document.documentElement.setAttribute('data-theme', next);
      }
      return next;
    });
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    const vars = buildBrandingCssVariables(branding);
    for (const [key, value] of Object.entries(vars)) {
      if (key === '--acedra-bg' && theme === 'dark') {
        root.style.removeProperty('--acedra-bg');
        continue;
      }
      root.style.setProperty(key, value);
    }
  }, [branding, theme]);

  useEffect(() => {
    if (!branding.faviconUrl || typeof document === 'undefined') return;
    let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (!link) {
      link = document.createElement('link');
      link.rel = 'icon';
      document.head.appendChild(link);
    }
    link.href = branding.faviconUrl;
  }, [branding.faviconUrl]);

  const safeCustomCss = useMemo(() => sanitizeCustomCss(branding.customCss ?? ''), [branding.customCss]);

  const value = useMemo(
    () => ({ theme, setTheme, toggleTheme, branding, setBranding }),
    [theme, setTheme, toggleTheme, branding],
  );

  return (
    <ThemeContext.Provider value={value}>
      {safeCustomCss ? <style id="acedra-institution-css">{safeCustomCss}</style> : null}
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used inside ThemeProvider');
  }
  return ctx;
}
