'use client';

import * as React from 'react';
import Link from 'next/link';
import { BookOpen, CheckSquare, Inbox, Plus, Users } from 'lucide-react';
import {
  Badge,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  ErrorState,
  PageHeader,
  PageSkeleton,
  StatCard,
} from '@/components/ui';

interface TeachCourse {
  id: string;
  code: string;
  title: string;
  status: string;
  deliveryMode: string;
}

interface SubmissionRow {
  id: string;
  assignmentTitle: string;
  studentName: string;
  status: string;
}

export default function InstructorDashboardPage() {
  const [courses, setCourses] = React.useState<TeachCourse[] | null>(null);
  const [submissions, setSubmissions] = React.useState<SubmissionRow[]>([]);
  const [quizzesCount, setQuizzesCount] = React.useState(0);
  const [error, setError] = React.useState('');

  React.useEffect(() => {
    Promise.all([
      fetch('/api/v1/courses?scope=teaching').then((r) => r.json()),
      fetch('/api/v1/submissions').then((r) => r.json()),
      fetch('/api/v1/quizzes').then((r) => r.json()),
    ])
      .then(([cD, sD, qD]) => {
        setCourses(cD.courses ?? []);
        setSubmissions(sD.submissions ?? []);
        setQuizzesCount((qD.quizzes ?? []).length);
      })
      .catch(() => setError('Failed to load instructor workspace'));
  }, []);

  if (error) return <ErrorState description={error} />;
  if (!courses) return <PageSkeleton />;

  const ungraded = submissions.filter((s) => s.status !== 'graded');

  return (
    <div className="space-y-6">
      <PageHeader
        title="Instructor Dashboard"
        description="Author courses, review learner submissions, manage gradebooks, and monitor course engagement."
        actions={
          <Link
            href="/teach/courses"
            className="inline-flex h-8 items-center gap-1.5 rounded-[var(--acedra-radius-sm)] bg-[var(--acedra-primary-interactive)] px-3 text-xs font-medium text-[var(--acedra-primary-foreground)]"
          >
            <Plus className="h-3.5 w-3.5" />
            Manage Courses
          </Link>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="My Courses" value={courses.length} icon={<BookOpen className="h-4 w-4" />} />
        <StatCard
          label="Published Courses"
          value={courses.filter((c) => c.status === 'published').length}
          icon={<Users className="h-4 w-4" />}
        />
        <StatCard label="Pending Grading" value={ungraded.length} icon={<Inbox className="h-4 w-4" />} />
        <StatCard label="Active Quizzes" value={quizzesCount} icon={<CheckSquare className="h-4 w-4" />} />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Assigned Courses</CardTitle>
            <Link href="/teach/courses" className="text-xs text-[var(--acedra-primary-interactive)] hover:underline">
              All courses
            </Link>
          </CardHeader>
          <CardContent>
            {courses.length === 0 ? (
              <EmptyState title="No courses yet" description="Create your first course to open the authoring studio." />
            ) : (
              <ul className="divide-y divide-[var(--acedra-border)]">
                {courses.map((c) => (
                  <li key={c.id} className="flex items-center justify-between py-3 text-xs">
                    <div>
                      <p className="font-semibold text-[var(--acedra-text-primary)]">{c.title}</p>
                      <p className="text-[var(--acedra-text-secondary)]">
                        {c.code} · {c.deliveryMode.replace('_', ' ')}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant={c.status === 'published' ? 'success' : 'warning'}>{c.status}</Badge>
                      <Link
                        href={`/teach/courses/${c.id}/builder`}
                        className="rounded border border-[var(--acedra-border)] px-2.5 py-1 font-medium hover:bg-[var(--acedra-surface-subtle)]"
                      >
                        Builder
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Submissions Queue</CardTitle>
            <Link href="/teach/submissions" className="text-xs text-[var(--acedra-primary-interactive)] hover:underline">
              Grade queue
            </Link>
          </CardHeader>
          <CardContent>
            {ungraded.length === 0 ? (
              <p className="text-xs text-[var(--acedra-text-secondary)]">All submissions have been graded.</p>
            ) : (
              <ul className="divide-y divide-[var(--acedra-border)]">
                {ungraded.slice(0, 6).map((s) => (
                  <li key={s.id} className="flex items-center justify-between py-2.5 text-xs">
                    <div>
                      <p className="font-medium">{s.assignmentTitle}</p>
                      <p className="text-[var(--acedra-text-secondary)]">{s.studentName}</p>
                    </div>
                    <Badge variant="warning">{s.status}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
