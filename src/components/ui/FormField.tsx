import * as React from 'react';
import { cn } from '@/lib/cn';

export function FormField({
  label,
  htmlFor,
  hint,
  error,
  required,
  children,
  className,
}: {
  label: string;
  htmlFor?: string;
  hint?: string;
  error?: string;
  required?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('space-y-1.5', className)}>
      <label
        htmlFor={htmlFor}
        className="block text-[13px] font-medium text-[var(--acedra-text-primary)]"
      >
        {label}
        {required ? <span className="ml-0.5 text-[var(--acedra-error)]">*</span> : null}
      </label>
      {children}
      {error ? (
        <p className="text-xs text-[var(--acedra-error)]" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs text-[var(--acedra-text-secondary)]">{hint}</p>
      ) : null}
    </div>
  );
}
