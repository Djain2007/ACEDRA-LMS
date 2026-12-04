'use client';

import * as React from 'react';
import Link from 'next/link';
import { ArrowRight, Award, BookOpen, CalendarClock, CheckCircle2, FileText } from 'lucide-react';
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
  ProgressBar,
  StatCard,
} from '@/components/ui';

interface EnrolledCourse {
  id: string;
  code: string;
  title: string;
  shortDescription: string | null;
  myEnrollment: { progressPercent: number; status: string; lastLessonId: string | null } | null;
}

interface AssignmentRow {
  id: string;
  title: string;
  dueAt: string | null;
  course: { title: string } | null;
}

interface AnnouncementRow {
  id: string;
  title: string;
  body: string;
  courseTitle: string | null;
  publishedAt: string;
}

export default function StudentDashboardPage() {
  const [userName, setUserName] = React.useState('Learner');
  const [courses, setCourses] = React.useState<EnrolledCourse[] | null>(null);
  const [assignments, setAssignments] = React.useState<AssignmentRow[]>([]);
  const [announcements, setAnnouncements] = React.useState<AnnouncementRow[]>([]);
  const [certCount, setCertCount] = React.useState(0);
  const [error, setError] = React.useState('');

  const load = React.useCallback(async () => {
    setError('');
    try {
      const [meRes, cRes, aRes, annRes, pRes] = await Promise.all([
        fetch('/api/v1/auth/me'),
        fetch('/api/v1/courses?scope=enrolled'),
        fetch('/api/v1/assignments?portal=learn'),
        fetch('/api/v1/announcements'),
        fetch('/api/v1/profile'),
      ]);
      const [meD, cD, aD, annD, pD] = await Promise.all([
        meRes.json(),
        cRes.json(),
        aRes.json(),
        annRes.json(),
        pRes.json(),
      ]);
      if (!cRes.ok) {
        setError(cD.error ?? 'Failed to load dashboard');
        return;
      }
      setUserName(meD.user?.displayName ?? 'Learner');
      setCourses(cD.courses ?? []);
      setAssignments(aD.assignments ?? []);
      setAnnouncements(annD.announcements ?? []);
      setCertCount((pD.certificates ?? []).length);
    } catch {
      setError('Failed to load learner dashboard');
    }
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  if (error) return <ErrorState description={error} onRetry={load} />;
  if (!courses) return <PageSkeleton />;

  const avgProgress =
    courses.length > 0
      ? Math.round(
          courses.reduce((acc, c) => acc + (c.myEnrollment?.progressPercent ?? 0), 0) / courses.length,
        )
      : 0;
  const completedCount = courses.filter((c) => (c.myEnrollment?.progressPercent ?? 0) >= 100).length;
  const continueCourse = courses.find((c) => (c.myEnrollment?.progressPercent ?? 0) < 100) ?? courses[0];

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Welcome back, ${userName}`}
        description="Track your active courses, upcoming deadlines, grades, and achievements."
        actions={
          <Link
            href="/learn/courses"
            className="inline-flex h-8 items-center rounded-[var(--acedra-radius-sm)] bg-[var(--acedra-primary-interactive)] px-3 text-xs font-medium text-[var(--acedra-primary-foreground)] hover:bg-[var(--acedra-primary-hover)] transition-colors"
          >
            Browse Courses
          </Link>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Enrolled Courses" value={courses.length} icon={<BookOpen className="h-4 w-4" />} />
        <StatCard label="Overall Progress" value={`${avgProgress}%`} icon={<CheckCircle2 className="h-4 w-4" />} />
        <StatCard label="Pending Assignments" value={assignments.length} icon={<FileText className="h-4 w-4" />} />
        <StatCard
          label="Certificates Earned"
          value={certCount}
          hint={`${completedCount} courses completed`}
          icon={<Award className="h-4 w-4" />}
        />
      </div>

      {continueCourse ? (
        <Card>
          <CardHeader>
            <CardTitle>Continue Learning</CardTitle>
            <Badge variant="primary">{continueCourse.code}</Badge>
          </CardHeader>
          <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex-1 space-y-2">
              <h3 className="text-base font-semibold text-[var(--acedra-text-primary)]">{continueCourse.title}</h3>
              <p className="text-xs text-[var(--acedra-text-secondary)]">
                {continueCourse.shortDescription ?? 'Resume your current module and coursework.'}
              </p>
              <ProgressBar value={continueCourse.myEnrollment?.progressPercent ?? 0} showPercent label="Course progress" />
            </div>
            <Link
              href={`/learn/courses/${continueCourse.id}`}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[var(--acedra-radius-sm)] bg-[var(--acedra-primary-interactive)] px-4 text-xs font-medium text-[var(--acedra-primary-foreground)] hover:bg-[var(--acedra-primary-hover)] transition-colors"
            >
              Resume Course
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </CardContent>
        </Card>
      ) : (
        <EmptyState
          title="No enrolled courses yet"
          description="Explore available courses in your institution or ask your administrator to enroll you."
          action={
            <Link
              href="/learn/courses"
              className="inline-flex h-8 items-center rounded-[var(--acedra-radius-sm)] bg-[var(--acedra-primary-interactive)] px-3 text-xs font-medium text-[var(--acedra-primary-foreground)]"
            >
              Explore Courses
            </Link>
          }
        />
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CalendarClock className="h-4 w-4 text-[var(--acedra-primary-interactive)]" />
              Upcoming Assignments
            </CardTitle>
            <Link href="/learn/assignments" className="text-xs text-[var(--acedra-primary-interactive)] hover:underline">
              View all
            </Link>
          </CardHeader>
          <CardContent>
            {assignments.length === 0 ? (
              <p className="text-xs text-[var(--acedra-text-secondary)]">No pending assignments.</p>
            ) : (
              <ul className="divide-y divide-[var(--acedra-border)]">
                {assignments.slice(0, 5).map((a) => (
                  <li key={a.id} className="flex items-center justify-between py-2.5 text-xs">
                    <div>
                      <p className="font-medium text-[var(--acedra-text-primary)]">{a.title}</p>
                      <p className="text-[var(--acedra-text-secondary)]">{a.course?.title ?? 'Course'}</p>
                    </div>
                    <span className="text-[var(--acedra-text-muted)]">
                      {a.dueAt ? `Due ${new Date(a.dueAt).toLocaleDateString()}` : 'No due date'}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Recent Announcements</CardTitle>
          </CardHeader>
          <CardContent>
            {announcements.length === 0 ? (
              <p className="text-xs text-[var(--acedra-text-secondary)]">No announcements posted yet.</p>
            ) : (
              <ul className="divide-y divide-[var(--acedra-border)]">
                {announcements.slice(0, 5).map((ann) => (
                  <li key={ann.id} className="py-2.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-[var(--acedra-text-primary)]">{ann.title}</span>
                      <span className="text-[11px] text-[var(--acedra-text-muted)]">
                        {new Date(ann.publishedAt).toLocaleDateString()}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[var(--acedra-text-secondary)] line-clamp-2">{ann.body}</p>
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
