'use client';

import * as React from 'react';
import { cn } from '@/lib/cn';

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  error?: boolean;
}

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, error, ...props }, ref) => (
    <textarea
      ref={ref}
      className={cn(
        'flex min-h-[84px] w-full rounded-[var(--acedra-radius-sm)] border bg-[var(--acedra-surface)] px-3 py-2 text-[13px] text-[var(--acedra-text-primary)] placeholder:text-[var(--acedra-text-muted)] transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-[var(--acedra-primary-interactive)]/30 focus:border-[var(--acedra-primary-interactive)] disabled:cursor-not-allowed disabled:opacity-50',
        error ? 'border-[var(--acedra-error)]' : 'border-[var(--acedra-border)]',
        className,
      )}
      {...props}
    />
  ),
);
Textarea.displayName = 'Textarea';
