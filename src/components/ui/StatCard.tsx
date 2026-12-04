import * as React from 'react';
import { cn } from '@/lib/cn';

export function StatCard({
  label,
  value,
  hint,
  icon,
  trend,
  className,
}: {
  label: string;
  value: string | number;
  hint?: string;
  icon?: React.ReactNode;
  trend?: { value: string; positive?: boolean };
  className?: string;
}) {
  return (
    <div
      className={cn(
        'rounded-[var(--acedra-radius-md)] border border-[var(--acedra-border)] bg-[var(--acedra-surface)] p-4 shadow-[var(--acedra-shadow-sm)]',
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[var(--acedra-text-secondary)]">{label}</span>
        {icon ? <span className="text-[var(--acedra-text-muted)]">{icon}</span> : null}
      </div>
      <div className="mt-2 flex items-baseline justify-between gap-2">
        <span className="text-2xl font-semibold tracking-tight text-[var(--acedra-text-primary)]">{value}</span>
        {trend ? (
          <span
            className={cn(
              'text-xs font-medium',
              trend.positive === false ? 'text-[var(--acedra-error)]' : 'text-[var(--acedra-success)]',
            )}
          >
            {trend.value}
          </span>
        ) : null}
      </div>
      {hint ? <p className="mt-1 text-xs text-[var(--acedra-text-muted)]">{hint}</p> : null}
    </div>
  );
}
