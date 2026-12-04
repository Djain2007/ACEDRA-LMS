'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  Activity,
  ArrowDown,
  ArrowUp,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  Eye,
  EyeOff,
  GraduationCap,
  Settings2,
  ShieldCheck,
  Users,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Dialog,
  DialogContent,
  ErrorState,
  PageHeader,
  PageSkeleton,
  StatCard,
} from '@/components/ui';
import { LineChart } from '@/components/charts/Charts';
import { useToast } from '@/components/providers/ToastProvider';

interface WidgetConfig {
  id: string;
  visible: boolean;
  order: number;
  size: 'sm' | 'md' | 'lg';
}

interface AdminDashboardData {
  metrics: {
    totalUsers: number;
    totalStudents: number;
    totalInstructors: number;
    activeCourses: number;
    totalCourses: number;
    pendingEnrollments: number;
    totalEnrollments: number;
    completionRate: number;
    recentLearningEventsCount: number;
  };
  enrollmentTrend: Array<{ label: string; value: number }>;
  upcomingAssessments: Array<{ id: string; title: string; type: string; dueAt: string }>;
  recentAuditEvents: Array<{ id: string; action: string; targetType: string; createdAt: string }>;
  recentActivities: Array<{ id: string; eventType: string; objectType: string; occurredAt: string }>;
  widgets: WidgetConfig[];
}

const WIDGET_LABELS: Record<string, string> = {
  kpis: 'Key Institutional Metrics',
  enrollment_trend: 'Enrollment Trends',
  recent_events: 'Recent Learning Activity',
  upcoming_assessments: 'Upcoming Assessments',
  system_health: 'System Health & Recent Admin Events',
};

export default function AdminDashboardPage() {
  const { toast } = useToast();
  const [data, setData] = React.useState<AdminDashboardData | null>(null);
  const [error, setError] = React.useState('');
  const [configOpen, setConfigOpen] = React.useState(false);
  const [savingLayout, setSavingLayout] = React.useState(false);

  const load = React.useCallback(async () => {
    setError('');
    try {
      const res = await fetch('/api/v1/admin/dashboard');
      const d = await res.json();
      if (!res.ok) {
        setError(d.error ?? 'Failed to load dashboard');
        return;
      }
      setData(d);
    } catch {
      setError('Network error while loading dashboard');
    }
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  const moveWidget = (index: number, delta: -1 | 1) => {
    if (!data) return;
    const sorted = [...data.widgets].sort((a, b) => a.order - b.order);
    const target = index + delta;
    if (target < 0 || target >= sorted.length) return;
    const temp = sorted[index]!;
    sorted[index] = sorted[target]!;
    sorted[target] = temp;
    const updated = sorted.map((w, i) => ({ ...w, order: i + 1 }));
    setData({ ...data, widgets: updated });
  };

  const toggleWidget = (id: string) => {
    if (!data) return;
    setData({
      ...data,
      widgets: data.widgets.map((w) => (w.id === id ? { ...w, visible: !w.visible } : w)),
    });
  };

  const saveLayout = async () => {
    if (!data) return;
    setSavingLayout(true);
    const res = await fetch('/api/v1/admin/dashboard', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ widgets: data.widgets }),
    });
    setSavingLayout(false);
    if (res.ok) {
      toast({ title: 'Dashboard layout saved', variant: 'success' });
      setConfigOpen(false);
    } else {
      toast({ title: 'Failed to save layout', variant: 'error' });
    }
  };

  if (error) return <ErrorState description={error} onRetry={load} />;
  if (!data) return <PageSkeleton />;

  const orderedWidgets = [...data.widgets].sort((a, b) => a.order - b.order).filter((w) => w.visible);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Institution Dashboard"
        description="Operational overview across learners, instructors, courses, and institutional governance."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => setConfigOpen(true)}>
              <Settings2 className="h-4 w-4" />
              Configure Widgets
            </Button>
            <Link
              href="/admin/users"
              className="inline-flex h-8 items-center rounded-[var(--acedra-radius-sm)] bg-[var(--acedra-primary-interactive)] px-3 text-xs font-medium text-[var(--acedra-primary-foreground)] hover:bg-[var(--acedra-primary-hover)] transition-colors"
            >
              Manage Users
            </Link>
          </>
        }
      />

      {orderedWidgets.map((w) => {
        if (w.id === 'kpis') {
          return (
            <div key={w.id} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              <StatCard label="Total Learners" value={data.metrics.totalStudents} icon={<GraduationCap className="h-4 w-4" />} />
              <StatCard label="Total Instructors" value={data.metrics.totalInstructors} icon={<Users className="h-4 w-4" />} />
              <StatCard
                label="Active Courses"
                value={data.metrics.activeCourses}
                hint={`${data.metrics.totalCourses} total courses`}
                icon={<BookOpen className="h-4 w-4" />}
              />
              <StatCard
                label="Pending Enrollments"
                value={data.metrics.pendingEnrollments}
                hint={`${data.metrics.totalEnrollments} total`}
                icon={<CalendarClock className="h-4 w-4" />}
              />
              <StatCard
                label="Completion Rate"
                value={`${data.metrics.completionRate}%`}
                hint={`${data.metrics.recentLearningEventsCount} recent events`}
                icon={<CheckCircle2 className="h-4 w-4" />}
              />
            </div>
          );
        }

        if (w.id === 'enrollment_trend') {
          return (
            <Card key={w.id}>
              <CardHeader>
                <CardTitle>Enrollment Trends (Last 6 Months)</CardTitle>
                <Badge variant="neutral">Live Records</Badge>
              </CardHeader>
              <CardContent>
                <LineChart data={data.enrollmentTrend} />
              </CardContent>
            </Card>
          );
        }

        if (w.id === 'recent_events') {
          return (
            <Card key={w.id}>
              <CardHeader>
                <CardTitle>Recent Learner Engagement & Activity</CardTitle>
                <Activity className="h-4 w-4 text-[var(--acedra-text-muted)]" />
              </CardHeader>
              <CardContent>
                {data.recentActivities.length === 0 ? (
                  <p className="text-xs text-[var(--acedra-text-secondary)]">
                    No learning activity events recorded yet. Events populate automatically as learners view lessons and submit coursework.
                  </p>
                ) : (
                  <ul className="divide-y divide-[var(--acedra-border)]">
                    {data.recentActivities.map((act) => (
                      <li key={act.id} className="flex items-center justify-between py-2.5 text-xs">
                        <span className="font-medium text-[var(--acedra-text-primary)]">
                          {act.eventType.replace(/_/g, ' ')} ({act.objectType})
                        </span>
                        <span className="text-[var(--acedra-text-muted)]">
                          {new Date(act.occurredAt).toLocaleString()}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          );
        }

        if (w.id === 'upcoming_assessments') {
          return (
            <Card key={w.id}>
              <CardHeader>
                <CardTitle>Upcoming Assessments</CardTitle>
              </CardHeader>
              <CardContent>
                {data.upcomingAssessments.length === 0 ? (
                  <p className="text-xs text-[var(--acedra-text-secondary)]">No upcoming assessment deadlines.</p>
                ) : (
                  <ul className="divide-y divide-[var(--acedra-border)]">
                    {data.upcomingAssessments.map((item) => (
                      <li key={item.id} className="flex items-center justify-between py-2.5 text-xs">
                        <div>
                          <span className="font-medium text-[var(--acedra-text-primary)]">{item.title}</span>
                          <Badge variant="info" className="ml-2">{item.type}</Badge>
                        </div>
                        <span className="text-[var(--acedra-text-secondary)]">
                          {new Date(item.dueAt).toLocaleDateString()}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          );
        }

        if (w.id === 'system_health') {
          return (
            <div key={w.id} className="grid gap-4 lg:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle>System Health</CardTitle>
                  <Badge variant="success">Operational</Badge>
                </CardHeader>
                <CardContent className="space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[var(--acedra-text-secondary)]">Database Connectivity</span>
                    <span className="inline-flex items-center gap-1 font-medium text-[var(--acedra-success)]">
                      <ShieldCheck className="h-3.5 w-3.5" /> Connected
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[var(--acedra-text-secondary)]">Active Accounts</span>
                    <span className="font-medium">{data.metrics.totalUsers}</span>
                  </div>
                  <div className="pt-2">
                    <Link href="/admin/settings" className="text-[var(--acedra-primary-interactive)] hover:underline">
                      Review system configuration →
                    </Link>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Recent Administrative Events</CardTitle>
                  <Link href="/admin/audit-logs" className="text-xs text-[var(--acedra-primary-interactive)] hover:underline">
                    View all
                  </Link>
                </CardHeader>
                <CardContent>
                  {data.recentAuditEvents.length === 0 ? (
                    <p className="text-xs text-[var(--acedra-text-secondary)]">No audit events recorded yet.</p>
                  ) : (
                    <ul className="divide-y divide-[var(--acedra-border)]">
                      {data.recentAuditEvents.map((ev) => (
                        <li key={ev.id} className="flex items-center justify-between py-2 text-xs">
                          <span className="font-medium text-[var(--acedra-text-primary)]">{ev.action}</span>
                          <span className="text-[var(--acedra-text-muted)]">
                            {new Date(ev.createdAt).toLocaleString()}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>
            </div>
          );
        }

        return null;
      })}

      <Dialog open={configOpen} onOpenChange={setConfigOpen}>
        <DialogContent
          title="Configure Dashboard Widgets"
          description="Show, hide, or reorder widgets on your institutional administration dashboard."
        >
          <div className="space-y-2">
            {[...data.widgets]
              .sort((a, b) => a.order - b.order)
              .map((w, idx) => (
                <div
                  key={w.id}
                  className="flex items-center justify-between rounded-[var(--acedra-radius-sm)] border border-[var(--acedra-border)] px-3 py-2"
                >
                  <span className="text-xs font-medium text-[var(--acedra-text-primary)]">
                    {WIDGET_LABELS[w.id] ?? w.id}
                  </span>
                  <div className="flex items-center gap-1">
                    <Button variant="ghost" size="icon" onClick={() => moveWidget(idx, -1)} aria-label="Move up">
                      <ArrowUp className="h-3.5 w-3.5" />
                    </Button>
                    <Button variant="ghost" size="icon" onClick={() => moveWidget(idx, 1)} aria-label="Move down">
                      <ArrowDown className="h-3.5 w-3.5" />
                    </Button>
                    <Button variant="ghost" size="icon" onClick={() => toggleWidget(w.id)} aria-label="Toggle visibility">
                      {w.visible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                    </Button>
                  </div>
                </div>
              ))}
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setConfigOpen(false)}>
              Cancel
            </Button>
            <Button loading={savingLayout} onClick={saveLayout}>
              Save Layout
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
