import * as React from 'react';
import { AlertCircle } from 'lucide-react';
import { Button } from './Button';

export function ErrorState({
  title = 'Unable to load data',
  description = 'An unexpected error occurred while processing your request.',
  onRetry,
}: {
  title?: string;
  description?: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center justify-center rounded-[var(--acedra-radius-md)] border border-[var(--acedra-error-border)] bg-[var(--acedra-error-bg)] px-6 py-8 text-center"
    >
      <AlertCircle className="h-6 w-6 text-[var(--acedra-error)]" aria-hidden="true" />
      <h3 className="mt-2.5 text-sm font-semibold text-[var(--acedra-text-primary)]">{title}</h3>
      <p className="mt-1 max-w-md text-xs text-[var(--acedra-text-secondary)]">{description}</p>
      {onRetry ? (
        <Button variant="outline" size="sm" onClick={onRetry} className="mt-4">
          Try again
        </Button>
      ) : null}
    </div>
  );
}
