'use client';

import * as React from 'react';
import Link from 'next/link';
import { BookOpen } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  EmptyState,
  ErrorState,
  PageHeader,
  PageSkeleton,
  ProgressBar,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@/components/ui';
import { useToast } from '@/components/providers/ToastProvider';

interface CourseItem {
  id: string;
  code: string;
  title: string;
  shortDescription: string | null;
  difficulty: string;
  deliveryMode: string;
  enrollmentMethod: string;
  status: string;
  myEnrollment: { status: string; progressPercent: number } | null;
}

export default function StudentCoursesPage() {
  const { toast } = useToast();
  const [courses, setCourses] = React.useState<CourseItem[] | null>(null);
  const [error, setError] = React.useState('');
  const [enrollingId, setEnrollingId] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    setError('');
    try {
      const res = await fetch('/api/v1/courses');
      const d = await res.json();
      if (!res.ok) setError(d.error ?? 'Failed to load courses');
      else setCourses(d.courses ?? []);
    } catch {
      setError('Failed to fetch courses');
    }
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  const handleEnroll = async (course: CourseItem) => {
    let enrollmentCode: string | undefined;
    if (course.enrollmentMethod === 'code') {
      enrollmentCode = window.prompt('Enter course enrollment code:') ?? undefined;
      if (!enrollmentCode) return;
    }
    setEnrollingId(course.id);
    const res = await fetch(`/api/v1/courses/${course.id}/enrollments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enrollmentCode }),
    });
    const d = await res.json();
    setEnrollingId(null);
    if (!res.ok) {
      toast({ title: 'Enrollment failed', description: d.error, variant: 'error' });
      return;
    }
    toast({ title: 'Enrolled successfully', variant: 'success' });
    load();
  };

  if (error) return <ErrorState description={error} onRetry={load} />;
  if (!courses) return <PageSkeleton />;

  const enrolled = courses.filter((c) => c.myEnrollment);
  const available = courses.filter((c) => !c.myEnrollment && c.status === 'published');

  return (
    <div className="space-y-6">
      <PageHeader title="My Courses" description="Access your active enrollments or self-enroll in open courses." />

      <Tabs defaultValue="enrolled">
        <TabsList>
          <TabsTrigger value="enrolled">Enrolled ({enrolled.length})</TabsTrigger>
          <TabsTrigger value="discover">Available Catalog ({available.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="enrolled">
          {enrolled.length === 0 ? (
            <EmptyState
              icon={<BookOpen className="h-5 w-5" />}
              title="No active enrollments"
              description="Switch to Available Catalog to self-enroll in open courses."
            />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {enrolled.map((c) => (
                <Card key={c.id} className="flex flex-col justify-between">
                  <CardContent className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[var(--acedra-text-secondary)]">{c.code}</span>
                      <Badge variant="primary">{c.deliveryMode.replace('_', ' ')}</Badge>
                    </div>
                    <h2 className="text-sm font-semibold text-[var(--acedra-text-primary)]">{c.title}</h2>
                    <p className="text-xs text-[var(--acedra-text-secondary)] line-clamp-2">
                      {c.shortDescription ?? 'Course curriculum and assessments.'}
                    </p>
                    <ProgressBar value={c.myEnrollment?.progressPercent ?? 0} showPercent />
                    <Link
                      href={`/learn/courses/${c.id}`}
                      className="inline-flex h-8 w-full items-center justify-center rounded-[var(--acedra-radius-sm)] bg-[var(--acedra-primary-interactive)] text-xs font-medium text-[var(--acedra-primary-foreground)] hover:bg-[var(--acedra-primary-hover)] transition-colors"
                    >
                      Open Course
                    </Link>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="discover">
          {available.length === 0 ? (
            <EmptyState title="No additional courses available" description="All published open courses are shown here." />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {available.map((c) => (
                <Card key={c.id}>
                  <CardContent className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[var(--acedra-text-secondary)]">{c.code}</span>
                      <Badge variant="neutral">{c.difficulty}</Badge>
                    </div>
                    <h2 className="text-sm font-semibold text-[var(--acedra-text-primary)]">{c.title}</h2>
                    <p className="text-xs text-[var(--acedra-text-secondary)] line-clamp-2">
                      {c.shortDescription ?? 'Structured course offering.'}
                    </p>
                    <Button
                      size="sm"
                      className="w-full"
                      loading={enrollingId === c.id}
                      disabled={c.enrollmentMethod === 'manual'}
                      onClick={() => handleEnroll(c)}
                    >
                      {c.enrollmentMethod === 'manual' ? 'Manual Enrollment Only' : 'Enroll Now'}
                    </Button>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
