'use client';

import * as React from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/cn';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline';
  size?: 'sm' | 'md' | 'lg' | 'icon';
  loading?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'primary', size = 'md', loading = false, disabled, children, ...props }, ref) => {
    const base =
      'inline-flex items-center justify-center gap-2 font-medium whitespace-nowrap rounded-[var(--acedra-radius-sm)] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50 disabled:pointer-events-none cursor-pointer';

    const variants: Record<NonNullable<ButtonProps['variant']>, string> = {
      primary:
        'bg-[var(--acedra-primary-interactive)] text-[var(--acedra-primary-foreground)] hover:bg-[var(--acedra-primary-hover)] shadow-[var(--acedra-shadow-sm)]',
      secondary:
        'bg-[var(--acedra-surface-subtle)] text-[var(--acedra-text-primary)] hover:bg-[var(--acedra-border)] border border-[var(--acedra-border)]',
      outline:
        'bg-[var(--acedra-surface)] text-[var(--acedra-text-primary)] border border-[var(--acedra-border)] hover:bg-[var(--acedra-surface-subtle)]',
      ghost:
        'bg-transparent text-[var(--acedra-text-secondary)] hover:bg-[var(--acedra-surface-subtle)] hover:text-[var(--acedra-text-primary)]',
      danger: 'bg-[var(--acedra-error)] text-white hover:opacity-90 shadow-[var(--acedra-shadow-sm)]',
    };

    const sizes: Record<NonNullable<ButtonProps['size']>, string> = {
      sm: 'h-8 px-3 text-xs',
      md: 'h-9 px-3.5 text-[13px]',
      lg: 'h-10 px-4 text-sm',
      icon: 'h-9 w-9 p-0',
    };

    return (
      <button
        ref={ref}
        disabled={disabled || loading}
        className={cn(base, variants[variant], sizes[size], className)}
        {...props}
      >
        {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
        {children}
      </button>
    );
  },
);
Button.displayName = 'Button';
