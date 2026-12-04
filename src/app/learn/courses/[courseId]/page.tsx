'use client';

import * as React from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  Bookmark,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Download,
  ExternalLink,
  FileText,
  Menu,
  MessageSquare,
  StickyNote,
  Video,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  EmptyState,
  ErrorState,
  PageSkeleton,
  ProgressBar,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
} from '@/components/ui';
import { useToast } from '@/components/providers/ToastProvider';

interface LessonDto {
  id: string;
  sectionId: string;
  title: string;
  lessonType: string;
  contentJson: Record<string, unknown>;
  durationMinutes: number | null;
  allowDownload: boolean;
  progress: { status: string; positionSeconds: number } | null;
  bookmarked: boolean;
  note: string;
}

interface SectionDto {
  id: string;
  title: string;
  lessons: LessonDto[];
}

interface CoursePlayerPayload {
  course: { id: string; code: string; title: string; shortDescription: string | null };
  enrollment: { progressPercent: number; lastLessonId: string | null } | null;
  instructors: Array<{ userId: string; displayName: string; email: string; instructorRole: string }>;
  announcements: Array<{ id: string; title: string; body: string; publishedAt: string }>;
  sections: SectionDto[];
}

export default function CoursePlayerPage() {
  const { courseId } = useParams<{ courseId: string }>();
  const searchParams = useSearchParams();
  const isPreview = searchParams.get('preview') === 'student';
  const { toast } = useToast();

  const [data, setData] = React.useState<CoursePlayerPayload | null>(null);
  const [activeLessonId, setActiveLessonId] = React.useState<string>('');
  const [sidebarOpen, setSidebarOpen] = React.useState(true);
  const [noteText, setNoteText] = React.useState('');
  const [playbackRate, setPlaybackRate] = React.useState(1);
  const [error, setError] = React.useState('');
  const videoRef = React.useRef<HTMLVideoElement | null>(null);

  const load = React.useCallback(async () => {
    setError('');
    try {
      const res = await fetch(`/api/v1/courses/${courseId}${isPreview ? '?preview=student' : ''}`);
      const d = await res.json();
      if (!res.ok) {
        setError(d.error ?? 'Unable to load course');
        return;
      }
      setData(d);
      const allLessons = (d.sections as SectionDto[]).flatMap((s) => s.lessons);
      if (allLessons.length > 0 && !activeLessonId) {
        const resume = allLessons.find((l) => l.id === d.enrollment?.lastLessonId) ?? allLessons[0]!;
        setActiveLessonId(resume.id);
        setNoteText(resume.note ?? '');
      }
    } catch {
      setError('Failed to fetch course content');
    }
  }, [courseId, isPreview, activeLessonId]);

  React.useEffect(() => {
    load();
  }, [load]);

  const flatLessons = React.useMemo(
    () => (data?.sections ?? []).flatMap((s) => s.lessons),
    [data],
  );
  const activeIndex = flatLessons.findIndex((l) => l.id === activeLessonId);
  const activeLesson = activeIndex >= 0 ? flatLessons[activeIndex]! : null;

  const selectLesson = React.useCallback((lesson: LessonDto) => {
    setActiveLessonId(lesson.id);
    setNoteText(lesson.note ?? '');
  }, []);

  // Keyboard navigation: J = next lesson, K = previous lesson
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement) return;
      if (e.key === 'j' && activeIndex < flatLessons.length - 1) {
        selectLesson(flatLessons[activeIndex + 1]!);
      } else if (e.key === 'k' && activeIndex > 0) {
        selectLesson(flatLessons[activeIndex - 1]!);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeIndex, flatLessons, selectLesson]);

  // Attach SCORM runtime API stub for scorm lessons
  React.useEffect(() => {
    if (!activeLesson || activeLesson.lessonType !== 'scorm') return;
    const win = window as unknown as Record<string, unknown>;
    win.API = {
      LMSInitialize: () => 'true',
      LMSSetValue: (k: string, v: string) => {
        if (k === 'cmi.core.lesson_status' && (v === 'completed' || v === 'passed')) {
          fetch(`/api/v1/courses/${courseId}/progress`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ lessonId: activeLesson.id, completed: true, scormCmiJson: { [k]: v } }),
          });
        }
        return 'true';
      },
      LMSCommit: () => 'true',
      LMSFinish: () => 'true',
    };
  }, [activeLesson, courseId]);

  const markComplete = async () => {
    if (!activeLesson) return;
    const res = await fetch(`/api/v1/courses/${courseId}/progress`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lessonId: activeLesson.id,
        completed: true,
        positionSeconds: videoRef.current ? Math.floor(videoRef.current.currentTime) : 0,
      }),
    });
    const d = await res.json();
    if (res.ok) {
      toast({
        title: d.issuedCertificateCode
          ? `Course completed! Certificate ${d.issuedCertificateCode} issued.`
          : 'Lesson marked complete',
        variant: 'success',
      });
      load();
    }
  };

  const toggleBookmark = async () => {
    if (!activeLesson) return;
    const next = !activeLesson.bookmarked;
    await fetch(`/api/v1/courses/${courseId}/progress`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lessonId: activeLesson.id, bookmark: next }),
    });
    toast({ title: next ? 'Bookmark saved' : 'Bookmark removed', variant: 'info' });
    load();
  };

  const saveNotes = async () => {
    if (!activeLesson) return;
    await fetch(`/api/v1/courses/${courseId}/progress`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lessonId: activeLesson.id, noteContent: noteText }),
    });
    toast({ title: 'Personal notes saved', variant: 'success' });
  };

  if (error) return <ErrorState description={error} onRetry={load} />;
  if (!data) return <PageSkeleton />;

  const renderLessonContent = (lesson: LessonDto) => {
    const c = lesson.contentJson;
    if (lesson.lessonType === 'video') {
      const url = String(c.videoUrl ?? c.url ?? '');
      return (
        <div className="space-y-4">
          {url ? (
            <div className="space-y-2">
              <video
                ref={videoRef}
                controls
                src={url}
                className="w-full rounded-[var(--acedra-radius-md)] border border-[var(--acedra-border)] bg-black max-h-[460px]"
                onLoadedMetadata={() => {
                  if (videoRef.current && lesson.progress?.positionSeconds) {
                    videoRef.current.currentTime = lesson.progress.positionSeconds;
                  }
                }}
              >
                {c.captionsUrl ? <track kind="captions" src={String(c.captionsUrl)} default /> : null}
              </video>
              <div className="flex items-center justify-between text-xs text-[var(--acedra-text-secondary)]">
                <span>Playback speed:</span>
                <div className="flex gap-1">
                  {[0.75, 1, 1.25, 1.5, 2].map((rate) => (
                    <button
                      key={rate}
                      type="button"
                      onClick={() => {
                        setPlaybackRate(rate);
                        if (videoRef.current) videoRef.current.playbackRate = rate;
                      }}
                      className={`rounded px-2 py-0.5 cursor-pointer ${
                        playbackRate === rate
                          ? 'bg-[var(--acedra-primary-interactive)] text-white'
                          : 'bg-[var(--acedra-surface-subtle)]'
                      }`}
                    >
                      {rate}x
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <EmptyState icon={<Video className="h-5 w-5" />} title="No video media attached" description="Instructor has not uploaded a video stream yet." />
          )}
          {c.transcript ? (
            <details className="rounded-[var(--acedra-radius-md)] border border-[var(--acedra-border)] p-3 text-xs">
              <summary className="cursor-pointer font-medium text-[var(--acedra-text-primary)]">Transcript</summary>
              <p className="mt-2 whitespace-pre-wrap text-[var(--acedra-text-secondary)]">{String(c.transcript)}</p>
            </details>
          ) : null}
        </div>
      );
    }

    if (lesson.lessonType === 'audio') {
      return <audio controls src={String(c.audioUrl ?? c.url ?? '')} className="w-full" />;
    }

    if (lesson.lessonType === 'pdf' || lesson.lessonType === 'presentation' || lesson.lessonType === 'resource') {
      const fileUrl = String(c.fileUrl ?? c.url ?? '');
      return (
        <div className="space-y-4">
          {fileUrl && lesson.lessonType === 'pdf' ? (
            <iframe
              src={fileUrl}
              title={lesson.title}
              className="h-[520px] w-full rounded-[var(--acedra-radius-md)] border border-[var(--acedra-border)]"
            />
          ) : null}
          {fileUrl && lesson.allowDownload ? (
            <a
              href={fileUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-9 items-center gap-2 rounded-[var(--acedra-radius-sm)] border border-[var(--acedra-border)] bg-[var(--acedra-surface)] px-4 text-xs font-medium hover:bg-[var(--acedra-surface-subtle)]"
            >
              <Download className="h-4 w-4" />
              Download Resource
            </a>
          ) : null}
          {c.summary ? <p className="acedra-prose">{String(c.summary)}</p> : null}
        </div>
      );
    }

    if (lesson.lessonType === 'external_link' || lesson.lessonType === 'live_session') {
      const url = String(c.url ?? c.meetingUrl ?? '');
      return (
        <Card>
          <CardContent className="space-y-3">
            <p className="text-sm text-[var(--acedra-text-secondary)]">
              {String(c.summary ?? 'Launch this external resource or live session in a new tab.')}
            </p>
            {url ? (
              <a
                href={url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-9 items-center gap-2 rounded-[var(--acedra-radius-sm)] bg-[var(--acedra-primary-interactive)] px-4 text-xs font-medium text-[var(--acedra-primary-foreground)]"
              >
                <ExternalLink className="h-4 w-4" />
                {lesson.lessonType === 'live_session' ? 'Join Live Session' : 'Open External Resource'}
              </a>
            ) : null}
          </CardContent>
        </Card>
      );
    }

    if (lesson.lessonType === 'embed' || lesson.lessonType === 'scorm' || lesson.lessonType === 'lti') {
      const url = String(c.embedUrl ?? c.launchUrl ?? c.packageUrl ?? c.url ?? '');
      return url ? (
        <iframe
          src={url}
          title={lesson.title}
          sandbox="allow-scripts allow-same-origin allow-forms"
          className="h-[520px] w-full rounded-[var(--acedra-radius-md)] border border-[var(--acedra-border)]"
        />
      ) : (
        <p className="text-xs text-[var(--acedra-text-secondary)]">Activity launch URL not configured.</p>
      );
    }

    if (lesson.lessonType === 'quiz') {
      return (
        <Card>
          <CardContent className="space-y-3">
            <p className="text-xs text-[var(--acedra-text-secondary)]">This lesson links to an assessment quiz.</p>
            <Link
              href={c.quizId ? `/learn/quizzes/${String(c.quizId)}` : '/learn/quizzes'}
              className="inline-flex h-9 items-center rounded-[var(--acedra-radius-sm)] bg-[var(--acedra-primary-interactive)] px-4 text-xs font-medium text-[var(--acedra-primary-foreground)]"
            >
              Open Quiz Assessment
            </Link>
          </CardContent>
        </Card>
      );
    }

    if (lesson.lessonType === 'assignment') {
      return (
        <Card>
          <CardContent className="space-y-3">
            <p className="text-xs text-[var(--acedra-text-secondary)]">Complete and submit this assignment in the coursework tracker.</p>
            <Link
              href="/learn/assignments"
              className="inline-flex h-9 items-center rounded-[var(--acedra-radius-sm)] bg-[var(--acedra-primary-interactive)] px-4 text-xs font-medium text-[var(--acedra-primary-foreground)]"
            >
              Go to Assignments
            </Link>
          </CardContent>
        </Card>
      );
    }

    // Default rich_text / interactive / discussion prose rendering
    const bodyText = String(c.markdown ?? c.html ?? c.body ?? 'Lesson content is ready.');
    return (
      <div className="acedra-prose whitespace-pre-wrap">
        {bodyText}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {isPreview ? (
        <div className="rounded-[var(--acedra-radius-sm)] border border-[var(--acedra-info-border)] bg-[var(--acedra-info-bg)] px-4 py-2 text-xs text-[var(--acedra-info)]">
          Student Preview Mode — Viewing only published modules and lessons.
        </div>
      ) : null}

      {/* Top Learning Header */}
      <div className="flex flex-col gap-3 rounded-[var(--acedra-radius-md)] border border-[var(--acedra-border)] bg-[var(--acedra-surface)] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3 min-w-0">
          <Button variant="outline" size="icon" onClick={() => setSidebarOpen((v) => !v)} aria-label="Toggle syllabus">
            <Menu className="h-4 w-4" />
          </Button>
          <div className="min-w-0">
            <p className="text-xs font-medium text-[var(--acedra-text-secondary)]">{data.course.code}</p>
            <h1 className="truncate text-base font-semibold text-[var(--acedra-text-primary)]">{data.course.title}</h1>
          </div>
        </div>
        <div className="w-full sm:w-56">
          <ProgressBar value={data.enrollment?.progressPercent ?? 0} showPercent label="Course progress" />
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className={`grid gap-5 ${sidebarOpen ? 'lg:grid-cols-[290px_1fr]' : 'grid-cols-1'}`}>
        {sidebarOpen ? (
          <aside className="rounded-[var(--acedra-radius-md)] border border-[var(--acedra-border)] bg-[var(--acedra-surface)] p-3 h-fit">
            <h2 className="px-2 pb-2 text-xs font-semibold uppercase tracking-wider text-[var(--acedra-text-secondary)]">
              Course Modules
            </h2>
            {data.sections.length === 0 ? (
              <p className="px-2 py-4 text-xs text-[var(--acedra-text-muted)]">No published modules yet.</p>
            ) : (
              <div className="space-y-4">
                {data.sections.map((sec) => (
                  <div key={sec.id}>
                    <p className="px-2 text-xs font-semibold text-[var(--acedra-text-primary)]">{sec.title}</p>
                    <ul className="mt-1.5 space-y-0.5">
                      {sec.lessons.map((les) => {
                        const isDone = les.progress?.status === 'completed';
                        const isCurrent = les.id === activeLesson?.id;
                        return (
                          <li key={les.id}>
                            <button
                              type="button"
                              onClick={() => selectLesson(les)}
                              className={`flex w-full items-center gap-2 rounded-[var(--acedra-radius-sm)] px-2 py-1.5 text-left text-xs transition-colors cursor-pointer ${
                                isCurrent
                                  ? 'bg-[var(--acedra-primary-interactive)]/10 text-[var(--acedra-primary-interactive)] font-medium'
                                  : 'text-[var(--acedra-text-secondary)] hover:bg-[var(--acedra-surface-subtle)]'
                              }`}
                            >
                              {isDone ? (
                                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[var(--acedra-success)]" />
                              ) : (
                                <Circle className="h-3.5 w-3.5 shrink-0 opacity-40" />
                              )}
                              <span className="truncate flex-1">{les.title}</span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </aside>
        ) : null}

        {/* Spacious Content Stage */}
        <div className="space-y-5 min-w-0">
          {!activeLesson ? (
            <EmptyState
              icon={<FileText className="h-5 w-5" />}
              title="Select a lesson to begin"
              description="Choose a lesson from the course module sidebar."
            />
          ) : (
            <Card>
              <CardContent className="p-6 sm:p-8 space-y-6">
                <div className="flex flex-col gap-3 border-b border-[var(--acedra-border)] pb-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <Badge variant="neutral">{activeLesson.lessonType.replace('_', ' ')}</Badge>
                      {activeLesson.durationMinutes ? (
                        <span className="text-xs text-[var(--acedra-text-muted)]">{activeLesson.durationMinutes} min</span>
                      ) : null}
                    </div>
                    <h2 className="mt-1.5 text-xl font-semibold text-[var(--acedra-text-primary)]">
                      {activeLesson.title}
                    </h2>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button variant="outline" size="sm" onClick={toggleBookmark}>
                      <Bookmark className={`h-3.5 w-3.5 ${activeLesson.bookmarked ? 'fill-current text-[var(--acedra-primary-interactive)]' : ''}`} />
                      {activeLesson.bookmarked ? 'Bookmarked' : 'Bookmark'}
                    </Button>
                    <Button
                      size="sm"
                      variant={activeLesson.progress?.status === 'completed' ? 'secondary' : 'primary'}
                      onClick={markComplete}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {activeLesson.progress?.status === 'completed' ? 'Completed' : 'Mark Complete'}
                    </Button>
                  </div>
                </div>

                <div className="min-h-[240px]">{renderLessonContent(activeLesson)}</div>

                {/* Prev / Next Bar */}
                <div className="flex items-center justify-between border-t border-[var(--acedra-border)] pt-4">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={activeIndex <= 0}
                    onClick={() => activeIndex > 0 && selectLesson(flatLessons[activeIndex - 1]!)}
                  >
                    <ChevronLeft className="h-4 w-4" />
                    Previous (K)
                  </Button>
                  <span className="text-xs text-[var(--acedra-text-muted)]">
                    Lesson {activeIndex + 1} of {flatLessons.length}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={activeIndex >= flatLessons.length - 1}
                    onClick={() => activeIndex < flatLessons.length - 1 && selectLesson(flatLessons[activeIndex + 1]!)}
                  >
                    Next (J)
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Notes, Discussions, Instructors & Announcements */}
          <Card>
            <CardContent className="p-5">
              <Tabs defaultValue="notes">
                <TabsList>
                  <TabsTrigger value="notes">
                    <StickyNote className="h-3.5 w-3.5" /> Personal Notes
                  </TabsTrigger>
                  <TabsTrigger value="announcements">Announcements ({data.announcements.length})</TabsTrigger>
                  <TabsTrigger value="instructors">Instructors ({data.instructors.length})</TabsTrigger>
                  <TabsTrigger value="discussions">
                    <MessageSquare className="h-3.5 w-3.5" /> Discussions
                  </TabsTrigger>
                </TabsList>

                <TabsContent value="notes" className="space-y-3">
                  <Textarea
                    rows={4}
                    placeholder="Write private study notes for this lesson..."
                    value={noteText}
                    onChange={(e) => setNoteText(e.target.value)}
                  />
                  <Button size="sm" onClick={saveNotes} disabled={!activeLesson}>
                    Save Notes
                  </Button>
                </TabsContent>

                <TabsContent value="announcements" className="space-y-3">
                  {data.announcements.length === 0 ? (
                    <p className="text-xs text-[var(--acedra-text-secondary)]">No course announcements yet.</p>
                  ) : (
                    data.announcements.map((a) => (
                      <div key={a.id} className="rounded border border-[var(--acedra-border)] p-3 text-xs">
                        <p className="font-semibold text-[var(--acedra-text-primary)]">{a.title}</p>
                        <p className="mt-1 text-[var(--acedra-text-secondary)]">{a.body}</p>
                      </div>
                    ))
                  )}
                </TabsContent>

                <TabsContent value="instructors" className="space-y-2">
                  {data.instructors.map((inst) => (
                    <div key={inst.userId} className="flex items-center justify-between text-xs py-1">
                      <span className="font-medium">{inst.displayName}</span>
                      <span className="text-[var(--acedra-text-secondary)]">{inst.email}</span>
                    </div>
                  ))}
                </TabsContent>

                <TabsContent value="discussions">
                  <Link
                    href="/learn/discussions"
                    className="inline-flex h-8 items-center rounded-[var(--acedra-radius-sm)] border border-[var(--acedra-border)] px-3 text-xs font-medium hover:bg-[var(--acedra-surface-subtle)]"
                  >
                    Open Course Discussions →
                  </Link>
                </TabsContent>
              </Tabs>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
