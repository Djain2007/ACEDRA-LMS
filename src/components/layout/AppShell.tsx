'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Bell,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Menu,
  Moon,
  Sun,
  User as UserIcon,
  X,
} from 'lucide-react';
import { cn } from '@/lib/cn';
import { useTheme } from '@/components/providers/ThemeProvider';
import { PORTAL_LABELS, PORTAL_NAVIGATION, type NavItemConfig, type PortalId } from '@/config/navigation';
import { NavIcon } from './NavIcon';
import { Avatar } from '@/components/ui/Avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/DropdownMenu';

export interface ShellUser {
  id: string;
  email: string;
  displayName: string;
  avatarUrl?: string | null;
  institutionId?: string | null;
  isPlatformUser?: boolean;
  permissions: string[];
  availablePortals: PortalId[];
  enabledModules?: Record<string, boolean>;
}

export function AppShell({
  portal,
  user,
  unreadNotifications = 0,
  children,
}: {
  portal: PortalId;
  user: ShellUser;
  unreadNotifications?: number;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { theme, toggleTheme, branding } = useTheme();
  const [collapsed, setCollapsed] = React.useState(false);
  const [mobileOpen, setMobileOpen] = React.useState(false);

  const navItems = React.useMemo(() => {
    const items = PORTAL_NAVIGATION[portal] ?? [];
    const permSet = new Set(user.permissions);
    const hasWildcard = permSet.has('*');
    const modules = user.enabledModules ?? {};
    return items.filter((item) => {
      const hasPerm = !item.requiredPermission || hasWildcard || permSet.has(item.requiredPermission);
      const isModOn = !item.moduleKey || modules[item.moduleKey] !== false;
      return hasPerm && isModOn;
    });
  }, [portal, user.permissions, user.enabledModules]);

  const sections = React.useMemo(() => {
    const map = new Map<string, NavItemConfig[]>();
    for (const item of navItems) {
      const sec = item.section ?? 'General';
      const arr = map.get(sec) ?? [];
      arr.push(item);
      map.set(sec, arr);
    }
    return Array.from(map.entries());
  }, [navItems]);

  const handleLogout = async () => {
    await fetch('/api/v1/auth/logout', { method: 'POST' });
    router.push('/login');
    router.refresh();
  };

  const activeLogo = theme === 'dark' && branding.darkLogoUrl ? branding.darkLogoUrl : branding.logoUrl;

  const sidebarContent = (isMobile: boolean) => (
    <div className="flex h-full flex-col bg-[var(--acedra-surface)] border-r border-[var(--acedra-border)]">
      {/* Brand header */}
      <div className="flex h-[var(--acedra-topbar-height)] items-center justify-between border-b border-[var(--acedra-border)] px-3.5">
        <Link
          href={`/${portal}`}
          className="flex items-center gap-2.5 min-w-0"
          onClick={() => isMobile && setMobileOpen(false)}
        >
          {activeLogo ? (
            <img src={activeLogo} alt={branding.institutionName} className="h-7 w-7 rounded object-contain shrink-0" />
          ) : (
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--acedra-radius-sm)] bg-[var(--acedra-primary)] text-xs font-semibold text-white">
              {branding.institutionName.slice(0, 2).toUpperCase()}
            </div>
          )}
          {(!collapsed || isMobile) && (
            <div className="min-w-0">
              <p className="truncate text-[13px] font-semibold text-[var(--acedra-text-primary)]">
                {branding.institutionName}
              </p>
              <p className="truncate text-[11px] text-[var(--acedra-text-muted)]">{PORTAL_LABELS[portal]}</p>
            </div>
          )}
        </Link>
        {isMobile ? (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation menu"
            className="rounded p-1.5 text-[var(--acedra-text-secondary)] hover:bg-[var(--acedra-surface-subtle)]"
          >
            <X className="h-4 w-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden lg:inline-flex rounded p-1 text-[var(--acedra-text-muted)] hover:bg-[var(--acedra-surface-subtle)] hover:text-[var(--acedra-text-primary)]"
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        )}
      </div>

      {/* Portal Switcher if user has >1 portal */}
      {user.availablePortals.length > 1 && (!collapsed || isMobile) ? (
        <div className="border-b border-[var(--acedra-border)] p-2.5">
          <div className="grid grid-cols-2 gap-1 rounded-[var(--acedra-radius-sm)] bg-[var(--acedra-surface-subtle)] p-1">
            {user.availablePortals.map((p) => (
              <Link
                key={p}
                href={`/${p}`}
                onClick={() => isMobile && setMobileOpen(false)}
                className={cn(
                  'rounded-[4px] px-2 py-1 text-center text-[11px] font-medium transition-colors',
                  p === portal
                    ? 'bg-[var(--acedra-surface)] text-[var(--acedra-text-primary)] shadow-[var(--acedra-shadow-sm)]'
                    : 'text-[var(--acedra-text-secondary)] hover:text-[var(--acedra-text-primary)]',
                )}
              >
                {PORTAL_LABELS[p]}
              </Link>
            ))}
          </div>
        </div>
      ) : null}

      {/* Navigation Sections */}
      <nav aria-label={`${PORTAL_LABELS[portal]} navigation`} className="flex-1 overflow-y-auto px-2.5 py-3 space-y-4">
        {sections.map(([sectionName, items]) => (
          <div key={sectionName}>
            {(!collapsed || isMobile) && (
              <p className="mb-1 px-2 text-[11px] font-medium uppercase tracking-wider text-[var(--acedra-text-muted)]">
                {sectionName}
              </p>
            )}
            <ul className="space-y-0.5">
              {items.map((item) => {
                const isActive =
                  item.href === `/${portal}` || item.href === '/admin/settings'
                    ? pathname === item.href
                    : pathname === item.href || pathname.startsWith(`${item.href}/`);

                return (
                  <li key={item.id}>
                    <Link
                      href={item.href}
                      onClick={() => isMobile && setMobileOpen(false)}
                      title={collapsed && !isMobile ? item.label : undefined}
                      className={cn(
                        'flex items-center gap-2.5 rounded-[var(--acedra-radius-sm)] px-2.5 py-1.5 text-[13px] font-medium transition-colors duration-150',
                        isActive
                          ? 'bg-[var(--acedra-primary-interactive)]/10 text-[var(--acedra-primary-interactive)]'
                          : 'text-[var(--acedra-text-secondary)] hover:bg-[var(--acedra-surface-subtle)] hover:text-[var(--acedra-text-primary)]',
                        collapsed && !isMobile && 'justify-center px-0',
                      )}
                    >
                      <NavIcon name={item.icon} className="h-4 w-4 shrink-0" />
                      {(!collapsed || isMobile) && <span className="truncate">{item.label}</span>}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[var(--acedra-bg)] text-[var(--acedra-text-primary)]">
      {/* Desktop Sidebar */}
      <aside
        className={cn(
          'hidden lg:block shrink-0 transition-[width] duration-150 sticky top-0 h-screen',
          collapsed ? 'w-[var(--acedra-sidebar-collapsed-width)]' : 'w-[var(--acedra-sidebar-width)]',
        )}
      >
        {sidebarContent(false)}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-64 max-w-[85vw] h-full">{sidebarContent(true)}</div>
        </div>
      ) : null}

      {/* Main Column */}
      <div className="flex flex-1 flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 flex h-[var(--acedra-topbar-height)] items-center justify-between gap-4 border-b border-[var(--acedra-border)] bg-[var(--acedra-surface)]/95 backdrop-blur px-4 sm:px-6 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden rounded-[var(--acedra-radius-sm)] p-1.5 text-[var(--acedra-text-secondary)] hover:bg-[var(--acedra-surface-subtle)]"
            >
              <Menu className="h-5 w-5" />
            </button>
            <span className="text-xs font-medium text-[var(--acedra-text-secondary)] truncate">
              {PORTAL_LABELS[portal]} Workspace
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="rounded-[var(--acedra-radius-sm)] p-2 text-[var(--acedra-text-secondary)] hover:bg-[var(--acedra-surface-subtle)] hover:text-[var(--acedra-text-primary)] transition-colors cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <Link
              href="/learn/notifications"
              aria-label="Notifications"
              className="relative rounded-[var(--acedra-radius-sm)] p-2 text-[var(--acedra-text-secondary)] hover:bg-[var(--acedra-surface-subtle)] hover:text-[var(--acedra-text-primary)] transition-colors"
            >
              <Bell className="h-4 w-4" />
              {unreadNotifications > 0 ? (
                <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-[var(--acedra-error)]" />
              ) : null}
            </Link>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="flex items-center gap-2 rounded-[var(--acedra-radius-sm)] px-2 py-1 hover:bg-[var(--acedra-surface-subtle)] transition-colors cursor-pointer"
                >
                  <Avatar name={user.displayName} src={user.avatarUrl} size="sm" />
                  <span className="hidden sm:inline text-[13px] font-medium text-[var(--acedra-text-primary)] max-w-[140px] truncate">
                    {user.displayName}
                  </span>
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <div className="px-2.5 py-1.5">
                  <p className="text-xs font-medium text-[var(--acedra-text-primary)]">{user.displayName}</p>
                  <p className="text-[11px] text-[var(--acedra-text-secondary)] truncate">{user.email}</p>
                </div>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => router.push('/learn/profile')}>
                  <UserIcon className="h-3.5 w-3.5" />
                  Profile & Security
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => router.push('/learn/settings')}>
                  <NavIcon name="Settings" className="h-3.5 w-3.5" />
                  Preferences
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem destructive onSelect={handleLogout}>
                  <LogOut className="h-3.5 w-3.5" />
                  Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        {/* Page Container */}
        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8 max-w-[1320px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
