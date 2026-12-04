import * as React from 'react';
import { cn } from '@/lib/cn';

export function ProgressBar({
  value,
  max = 100,
  label,
  showPercent = false,
  className,
}: {
  value: number;
  max?: number;
  label?: string;
  showPercent?: boolean;
  className?: string;
}) {
  const pct = max > 0 ? Math.min(100, Math.max(0, Math.round((value / max) * 100))) : 0;

  return (
    <div className={cn('w-full', className)}>
      {(label || showPercent) && (
        <div className="mb-1 flex items-center justify-between text-xs text-[var(--acedra-text-secondary)]">
          <span>{label}</span>
          {showPercent ? <span className="font-medium text-[var(--acedra-text-primary)]">{pct}%</span> : null}
        </div>
      )}
      <div
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={label ?? 'Progress'}
        className="h-2 w-full overflow-hidden rounded-full bg-[var(--acedra-surface-subtle)]"
      >
        <div
          className="h-full rounded-full bg-[var(--acedra-primary-interactive)] transition-all duration-200"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
