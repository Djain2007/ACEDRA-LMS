import * as React from 'react';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';

export interface BreadcrumbItem {
  label: string;
  href?: string;
}

export function Breadcrumb({ items }: { items: BreadcrumbItem[] }) {
  return (
    <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-[var(--acedra-text-secondary)]">
      {items.map((item, idx) => (
        <React.Fragment key={`${item.label}-${idx}`}>
          {idx > 0 ? <ChevronRight className="h-3.5 w-3.5 text-[var(--acedra-text-muted)]" aria-hidden="true" /> : null}
          {item.href ? (
            <Link href={item.href} className="hover:text-[var(--acedra-text-primary)] transition-colors">
              {item.label}
            </Link>
          ) : (
            <span className="font-medium text-[var(--acedra-text-primary)]">{item.label}</span>
          )}
        </React.Fragment>
      ))}
    </nav>
  );
}
