'use client';

import * as React from 'react';
import { Download, Printer } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, PageHeader } from '@/components/ui';

export default function AdminReportsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Reports & Data Export"
        description="Export institutional enrollment, completion, OneRoster, and printable PDF compliance summaries."
      />

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader><CardTitle>Enrollment & Progress CSV</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-xs">
            <p className="text-[var(--acedra-text-secondary)]">
              Download all learner enrollments, course codes, statuses, and completion percentages.
            </p>
            <a
              href="/api/v1/reports/export?format=csv"
              className="inline-flex h-8 items-center gap-1.5 rounded-[var(--acedra-radius-sm)] bg-[var(--acedra-primary-interactive)] px-3 text-xs font-medium text-[var(--acedra-primary-foreground)]"
            >
              <Download className="h-3.5 w-3.5" /> Download CSV
            </a>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Printable PDF Report</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-xs">
            <p className="text-[var(--acedra-text-secondary)]">
              Generate a print-ready institutional summary optimized for browser Save as PDF.
            </p>
            <a
              href="/api/v1/reports/export?format=html"
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-8 items-center gap-1.5 rounded-[var(--acedra-radius-sm)] border border-[var(--acedra-border)] px-3 text-xs font-medium hover:bg-[var(--acedra-surface-subtle)]"
            >
              <Printer className="h-3.5 w-3.5" /> Open Print / PDF View
            </a>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>OneRoster 1.2 Users CSV</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-xs">
            <p className="text-[var(--acedra-text-secondary)]">
              Export institutional users formatted to the 1EdTech OneRoster 1.2 `users.csv` schema.
            </p>
            <a
              href="/api/v1/standards?format=oneroster_users"
              className="inline-flex h-8 items-center gap-1.5 rounded-[var(--acedra-radius-sm)] border border-[var(--acedra-border)] px-3 text-xs font-medium hover:bg-[var(--acedra-surface-subtle)]"
            >
              <Download className="h-3.5 w-3.5" /> Export OneRoster CSV
            </a>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Full Institution JSON Archive</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-xs">
            <p className="text-[var(--acedra-text-secondary)]">
              Audited portable JSON export of courses, enrollments, certificates, and users (secrets omitted).
            </p>
            <a
              href="/api/v1/admin/export"
              className="inline-flex h-8 items-center gap-1.5 rounded-[var(--acedra-radius-sm)] border border-[var(--acedra-border)] px-3 text-xs font-medium hover:bg-[var(--acedra-surface-subtle)]"
            >
              <Download className="h-3.5 w-3.5" /> Export Institution JSON
            </a>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
