'use client';

import * as React from 'react';
import { cn } from '@/lib/cn';

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  options?: SelectOption[];
  error?: boolean;
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, options, error, children, ...props }, ref) => (
    <select
      ref={ref}
      className={cn(
        'flex h-9 w-full rounded-[var(--acedra-radius-sm)] border bg-[var(--acedra-surface)] px-3 py-1.5 text-[13px] text-[var(--acedra-text-primary)] transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-[var(--acedra-primary-interactive)]/30 focus:border-[var(--acedra-primary-interactive)] disabled:cursor-not-allowed disabled:opacity-50',
        error ? 'border-[var(--acedra-error)]' : 'border-[var(--acedra-border)]',
        className,
      )}
      {...props}
    >
      {options
        ? options.map((opt) => (
            <option key={opt.value} value={opt.value} disabled={opt.disabled}>
              {opt.label}
            </option>
          ))
        : children}
    </select>
  ),
);
Select.displayName = 'Select';
