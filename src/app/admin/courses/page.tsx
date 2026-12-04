'use client';

import * as React from 'react';
import Link from 'next/link';
import { Badge, DataTable, ErrorState, PageHeader, PageSkeleton } from '@/components/ui';

interface CourseRow {
  id: string;
  code: string;
  title: string;
  status: string;
  visibility: string;
  deliveryMode: string;
}

export default function AdminCoursesPage() {
  const [courses, setCourses] = React.useState<CourseRow[] | null>(null);
  const [error, setError] = React.useState('');

  React.useEffect(() => {
    fetch('/api/v1/courses?scope=all')
      .then((r) => r.json())
      .then((d) => setCourses(d.courses ?? []))
      .catch(() => setError('Failed to load courses'));
  }, []);

  if (error) return <ErrorState description={error} />;
  if (!courses) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Course Management"
        description="Institution-wide catalog of active, draft, and template courses."
        actions={
          <Link
            href="/teach/courses"
            className="inline-flex h-8 items-center rounded-[var(--acedra-radius-sm)] bg-[var(--acedra-primary-interactive)] px-3 text-xs font-medium text-[var(--acedra-primary-foreground)]"
          >
            Create Course
          </Link>
        }
      />

      <DataTable
        data={courses}
        keyField={(c) => c.id}
        searchable
        searchFilter={(c, q) => c.title.toLowerCase().includes(q) || c.code.toLowerCase().includes(q)}
        columns={[
          { key: 'code', header: 'Code', render: (c) => <span className="font-mono text-xs">{c.code}</span> },
          { key: 'title', header: 'Title', render: (c) => <span className="font-medium">{c.title}</span> },
          { key: 'mode', header: 'Delivery', render: (c) => c.deliveryMode.replace('_', ' ') },
          { key: 'vis', header: 'Visibility', render: (c) => <Badge variant="neutral">{c.visibility}</Badge> },
          {
            key: 'status',
            header: 'Status',
            render: (c) => <Badge variant={c.status === 'published' ? 'success' : 'warning'}>{c.status}</Badge>,
          },
          {
            key: 'action',
            header: 'Studio',
            align: 'right',
            render: (c) => (
              <Link href={`/teach/courses/${c.id}/builder`} className="text-xs text-[var(--acedra-primary-interactive)] hover:underline">
                Open Builder →
              </Link>
            ),
          },
        ]}
      />
    </div>
  );
}
