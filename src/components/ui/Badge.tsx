import * as React from 'react';
import { cn } from '@/lib/cn';

export type BadgeVariant = 'neutral' | 'primary' | 'success' | 'warning' | 'error' | 'info';

export function Badge({
  children,
  variant = 'neutral',
  className,
}: {
  children: React.ReactNode;
  variant?: BadgeVariant;
  className?: string;
}) {
  const styles: Record<BadgeVariant, string> = {
    neutral:
      'bg-[var(--acedra-surface-subtle)] text-[var(--acedra-text-secondary)] border-[var(--acedra-border)]',
    primary:
      'bg-[var(--acedra-primary-interactive)]/10 text-[var(--acedra-primary-interactive)] border-[var(--acedra-primary-interactive)]/25',
    success:
      'bg-[var(--acedra-success-bg)] text-[var(--acedra-success)] border-[var(--acedra-success-border)]',
    warning:
      'bg-[var(--acedra-warning-bg)] text-[var(--acedra-warning)] border-[var(--acedra-warning-border)]',
    error:
      'bg-[var(--acedra-error-bg)] text-[var(--acedra-error)] border-[var(--acedra-error-border)]',
    info: 'bg-[var(--acedra-info-bg)] text-[var(--acedra-info)] border-[var(--acedra-info-border)]',
  };

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-[var(--acedra-radius-sm)] border px-2 py-0.5 text-[11px] font-medium leading-4',
        styles[variant],
        className,
      )}
    >
      {children}
    </span>
  );
}
