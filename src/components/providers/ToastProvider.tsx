'use client';

import React, { createContext, useCallback, useContext, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, X, AlertTriangle } from 'lucide-react';
import { cn } from '@/lib/cn';

export type ToastVariant = 'info' | 'success' | 'warning' | 'error';

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  variant: ToastVariant;
}

interface ToastContextValue {
  toast: (opts: Omit<ToastItem, 'id'> & { durationMs?: number }) => void;
  dismiss: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback(
    ({
      title,
      description,
      variant = 'info',
      durationMs = 4500,
    }: Omit<ToastItem, 'id'> & { durationMs?: number }) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      setItems((prev) => [...prev.slice(-4), { id, title, description, variant }]);
      if (durationMs > 0) {
        setTimeout(() => dismiss(id), durationMs);
      }
    },
    [dismiss],
  );

  const icons: Record<ToastVariant, React.ReactNode> = {
    info: <Info className="h-4 w-4 text-[var(--acedra-info)] shrink-0 mt-0.5" />,
    success: <CheckCircle2 className="h-4 w-4 text-[var(--acedra-success)] shrink-0 mt-0.5" />,
    warning: <AlertTriangle className="h-4 w-4 text-[var(--acedra-warning)] shrink-0 mt-0.5" />,
    error: <AlertCircle className="h-4 w-4 text-[var(--acedra-error)] shrink-0 mt-0.5" />,
  };

  return (
    <ToastContext.Provider value={{ toast, dismiss }}>
      {children}
      <div
        aria-live="polite"
        aria-label="Notifications"
        className="fixed bottom-4 right-4 z-[100] flex flex-col gap-2 w-full max-w-sm pointer-events-none px-4 sm:px-0"
      >
        {items.map((item) => (
          <div
            key={item.id}
            role="status"
            className={cn(
              'pointer-events-auto flex items-start gap-3 rounded-[var(--acedra-radius-md)] border bg-[var(--acedra-surface)] p-3.5 shadow-[var(--acedra-shadow-md)] transition-all duration-150',
              item.variant === 'error' && 'border-[var(--acedra-error-border)]',
              item.variant === 'success' && 'border-[var(--acedra-success-border)]',
              item.variant === 'warning' && 'border-[var(--acedra-warning-border)]',
            )}
          >
            {icons[item.variant]}
            <div className="flex-1 min-w-0">
              <p className="text-[13px] font-medium text-[var(--acedra-text-primary)]">{item.title}</p>
              {item.description ? (
                <p className="mt-0.5 text-xs text-[var(--acedra-text-secondary)]">{item.description}</p>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => dismiss(item.id)}
              aria-label="Dismiss notification"
              className="rounded p-1 text-[var(--acedra-text-secondary)] hover:bg-[var(--acedra-surface-subtle)] hover:text-[var(--acedra-text-primary)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside ToastProvider');
  return ctx;
}
