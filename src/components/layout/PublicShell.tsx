'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Menu, Moon, Sun, X } from 'lucide-react';
import { useTheme } from '@/components/providers/ThemeProvider';
import { cn } from '@/lib/cn';

const PUBLIC_LINKS = [
  { href: '/', label: 'Home' },
  { href: '/features', label: 'Features' },
  { href: '/catalog', label: 'Course Catalog' },
  { href: '/about', label: 'About' },
  { href: '/contact', label: 'Contact' },
];

export function PublicShell({
  children,
  catalogEnabled = true,
  isAuthenticated = false,
  workspaceHref = '/learn',
}: {
  children: React.ReactNode;
  catalogEnabled?: boolean;
  isAuthenticated?: boolean;
  workspaceHref?: string;
}) {
  const pathname = usePathname();
  const { theme, toggleTheme, branding } = useTheme();
  const [mobileMenu, setMobileMenu] = React.useState(false);

  const links = catalogEnabled ? PUBLIC_LINKS : PUBLIC_LINKS.filter((l) => l.href !== '/catalog');
  const activeLogo = theme === 'dark' && branding.darkLogoUrl ? branding.darkLogoUrl : branding.logoUrl;

  return (
    <div className="flex min-h-screen flex-col bg-[var(--acedra-bg)] text-[var(--acedra-text-primary)]">
      <header className="sticky top-0 z-40 border-b border-[var(--acedra-border)] bg-[var(--acedra-surface)]/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            {activeLogo ? (
              <img src={activeLogo} alt={branding.institutionName} className="h-7 w-7 rounded object-contain" />
            ) : (
              <div className="flex h-7 w-7 items-center justify-center rounded-[var(--acedra-radius-sm)] bg-[var(--acedra-primary)] text-xs font-semibold text-white">
                {branding.institutionName.slice(0, 2).toUpperCase()}
              </div>
            )}
            <span className="text-sm font-semibold tracking-tight text-[var(--acedra-text-primary)]">
              {branding.institutionName}
            </span>
          </Link>

          <nav aria-label="Public navigation" className="hidden md:flex items-center gap-1">
            {links.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className={cn(
                  'rounded-[var(--acedra-radius-sm)] px-3 py-1.5 text-[13px] font-medium transition-colors',
                  pathname === link.href
                    ? 'bg-[var(--acedra-surface-subtle)] text-[var(--acedra-text-primary)]'
                    : 'text-[var(--acedra-text-secondary)] hover:text-[var(--acedra-text-primary)]',
                )}
              >
                {link.label}
              </Link>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="rounded-[var(--acedra-radius-sm)] p-2 text-[var(--acedra-text-secondary)] hover:bg-[var(--acedra-surface-subtle)] cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            {isAuthenticated ? (
              <Link
                href={workspaceHref}
                className="inline-flex h-8 items-center rounded-[var(--acedra-radius-sm)] bg-[var(--acedra-primary-interactive)] px-3 text-xs font-medium text-[var(--acedra-primary-foreground)] hover:bg-[var(--acedra-primary-hover)] transition-colors"
              >
                Open Workspace
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="hidden sm:inline-flex h-8 items-center rounded-[var(--acedra-radius-sm)] border border-[var(--acedra-border)] bg-[var(--acedra-surface)] px-3 text-xs font-medium text-[var(--acedra-text-primary)] hover:bg-[var(--acedra-surface-subtle)] transition-colors"
                >
                  Sign in
                </Link>
                <Link
                  href="/register"
                  className="inline-flex h-8 items-center rounded-[var(--acedra-radius-sm)] bg-[var(--acedra-primary-interactive)] px-3 text-xs font-medium text-[var(--acedra-primary-foreground)] hover:bg-[var(--acedra-primary-hover)] transition-colors"
                >
                  Get started
                </Link>
              </>
            )}
            <button
              type="button"
              onClick={() => setMobileMenu((v) => !v)}
              aria-label="Toggle menu"
              className="md:hidden rounded-[var(--acedra-radius-sm)] p-1.5 text-[var(--acedra-text-secondary)] hover:bg-[var(--acedra-surface-subtle)]"
            >
              {mobileMenu ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {mobileMenu ? (
          <div className="border-t border-[var(--acedra-border)] bg-[var(--acedra-surface)] px-4 py-3 md:hidden space-y-1">
            {links.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                onClick={() => setMobileMenu(false)}
                className="block rounded-[var(--acedra-radius-sm)] px-3 py-2 text-sm font-medium text-[var(--acedra-text-primary)] hover:bg-[var(--acedra-surface-subtle)]"
              >
                {link.label}
              </Link>
            ))}
            {!isAuthenticated ? (
              <Link
                href="/login"
                onClick={() => setMobileMenu(false)}
                className="block rounded-[var(--acedra-radius-sm)] px-3 py-2 text-sm font-medium text-[var(--acedra-primary-interactive)] hover:bg-[var(--acedra-surface-subtle)]"
              >
                Sign in
              </Link>
            ) : null}
          </div>
        ) : null}
      </header>

      <main className="flex-1">{children}</main>

      <footer className="border-t border-[var(--acedra-border)] bg-[var(--acedra-surface)]">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-6 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="text-xs text-[var(--acedra-text-secondary)]">
            <span className="font-medium text-[var(--acedra-text-primary)]">{branding.institutionName}</span>
            {' — '}
            {branding.footerText ?? 'Learning infrastructure, built for everyone.'}
          </div>
          <div className="flex items-center gap-4 text-xs text-[var(--acedra-text-secondary)]">
            <Link href="/features" className="hover:text-[var(--acedra-text-primary)]">
              Features
            </Link>
            <Link href="/about" className="hover:text-[var(--acedra-text-primary)]">
              About
            </Link>
            <Link href="/contact" className="hover:text-[var(--acedra-text-primary)]">
              Contact
            </Link>
            <Link href="/verify/lookup" className="hover:text-[var(--acedra-text-primary)]">
              Verify Certificate
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
