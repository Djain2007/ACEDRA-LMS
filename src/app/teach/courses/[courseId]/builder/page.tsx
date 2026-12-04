'use client';

import * as React from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  BookmarkPlus,
  Check,
  Eye,
  GripVertical,
  Plus,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Checkbox,
  Dialog,
  DialogContent,
  ErrorState,
  FormField,
  Input,
  PageHeader,
  PageSkeleton,
  Select,
  Switch,
  Textarea,
} from '@/components/ui';
import { useToast } from '@/components/providers/ToastProvider';

const LESSON_TYPE_OPTIONS = [
  { value: 'rich_text', label: '1. Rich-Text Lesson' },
  { value: 'video', label: '2. Video Lesson' },
  { value: 'audio', label: '3. Audio Lesson' },
  { value: 'pdf', label: '4. PDF Document' },
  { value: 'presentation', label: '5. Presentation Slides' },
  { value: 'resource', label: '6. Downloadable Resource' },
  { value: 'external_link', label: '7. External Link' },
  { value: 'embed', label: '8. Embedded Content' },
  { value: 'quiz', label: '9. Quiz Assessment' },
  { value: 'assignment', label: '10. Assignment Activity' },
  { value: 'discussion', label: '11. Discussion Activity' },
  { value: 'interactive', label: '12. Interactive Activity' },
  { value: 'live_session', label: '13. Live Session Link' },
  { value: 'scorm', label: '14. SCORM Package' },
  { value: 'lti', label: '15. External LTI Tool' },
];

interface BuilderLesson {
  id: string;
  sectionId: string;
  title: string;
  lessonType: string;
  contentJson: Record<string, unknown>;
  isPublished: boolean;
  isRequired: boolean;
  durationMinutes: number | null;
  allowDownload: boolean;
  versionNumber: number;
}

interface BuilderSection {
  id: string;
  title: string;
  isPublished: boolean;
  lessons: BuilderLesson[];
}

function SortableLessonRow({
  lesson,
  selected,
  onSelect,
}: {
  lesson: BuilderLesson;
  selected: boolean;
  onSelect: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({ id: lesson.id });
  const style = { transform: CSS.Transform.toString(transform), transition };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`flex items-center gap-2 rounded-[var(--acedra-radius-sm)] border px-2.5 py-2 text-xs transition-colors ${
        selected
          ? 'border-[var(--acedra-primary-interactive)] bg-[var(--acedra-primary-interactive)]/10'
          : 'border-[var(--acedra-border)] bg-[var(--acedra-surface)]'
      }`}
    >
      <button
        type="button"
        {...attributes}
        {...listeners}
        aria-label="Drag to reorder lesson"
        className="cursor-grab text-[var(--acedra-text-muted)] hover:text-[var(--acedra-text-primary)]"
      >
        <GripVertical className="h-3.5 w-3.5" />
      </button>
      <button type="button" onClick={onSelect} className="flex-1 text-left truncate cursor-pointer">
        <span className="font-medium text-[var(--acedra-text-primary)]">{lesson.title}</span>
      </button>
      <Badge variant={lesson.isPublished ? 'success' : 'neutral'}>
        {lesson.isPublished ? 'Pub' : 'Draft'}
      </Badge>
    </div>
  );
}

export default function CourseBuilderPage() {
  const { courseId } = useParams<{ courseId: string }>();
  const { toast } = useToast();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  const [course, setCourse] = React.useState<{
    id: string;
    code: string;
    title: string;
    status: string;
    visibility: string;
  } | null>(null);
  const [sections, setSections] = React.useState<BuilderSection[]>([]);
  const [blocks, setBlocks] = React.useState<Array<{ id: string; title: string; blockType: string; contentJson: Record<string, unknown> }>>([]);
  const [selectedLesson, setSelectedLesson] = React.useState<BuilderLesson | null>(null);
  const [saveState, setSaveState] = React.useState<'saved' | 'unsaved' | 'saving'>('saved');
  const [newSectionOpen, setNewSectionOpen] = React.useState(false);
  const [newSectionTitle, setNewSectionTitle] = React.useState('');
  const [error, setError] = React.useState('');

  const load = React.useCallback(async () => {
    try {
      const [cRes, bRes] = await Promise.all([
        fetch(`/api/v1/courses/${courseId}`),
        fetch('/api/v1/content-blocks'),
      ]);
      const [cD, bD] = await Promise.all([cRes.json(), bRes.json()]);
      if (!cRes.ok) {
        setError(cD.error ?? 'Unable to load course builder');
        return;
      }
      setCourse(cD.course);
      setSections(cD.sections ?? []);
      setBlocks(bD.blocks ?? []);
      if (!selectedLesson) {
        const first = (cD.sections as BuilderSection[])[0]?.lessons[0] ?? null;
        if (first) setSelectedLesson(first);
      }
    } catch {
      setError('Failed to fetch course studio');
    }
  }, [courseId, selectedLesson]);

  React.useEffect(() => {
    load();
  }, [load]);

  const persistLesson = React.useCallback(
    async (lesson: BuilderLesson, snapshot = false) => {
      setSaveState('saving');
      const res = await fetch(`/api/v1/courses/${courseId}/lessons`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lessonId: lesson.id,
          title: lesson.title,
          lessonType: lesson.lessonType,
          contentJson: lesson.contentJson,
          isPublished: lesson.isPublished,
          isRequired: lesson.isRequired,
          durationMinutes: lesson.durationMinutes,
          allowDownload: lesson.allowDownload,
          createVersionSnapshot: snapshot,
        }),
      });
      if (res.ok) {
        const d = await res.json();
        setSaveState('saved');
        setSelectedLesson((prev) => (prev && prev.id === lesson.id ? { ...prev, versionNumber: d.versionNumber } : prev));
        if (snapshot) toast({ title: `Saved version v${d.versionNumber}`, variant: 'success' });
      } else {
        setSaveState('unsaved');
      }
    },
    [courseId, toast],
  );

  // Debounced autosave when selectedLesson changes
  React.useEffect(() => {
    if (saveState !== 'unsaved' || !selectedLesson) return;
    const t = setTimeout(() => {
      persistLesson(selectedLesson, false);
    }, 900);
    return () => clearTimeout(t);
  }, [saveState, selectedLesson, persistLesson]);

  const updateSelected = (patch: Partial<BuilderLesson>) => {
    if (!selectedLesson) return;
    const next = { ...selectedLesson, ...patch };
    setSelectedLesson(next);
    setSections((prev) =>
      prev.map((sec) => ({
        ...sec,
        lessons: sec.lessons.map((l) => (l.id === next.id ? next : l)),
      })),
    );
    setSaveState('unsaved');
  };

  const handleCreateSection = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch(`/api/v1/courses/${courseId}/sections`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: newSectionTitle, isPublished: true }),
    });
    if (res.ok) {
      setNewSectionTitle('');
      setNewSectionOpen(false);
      load();
    }
  };

  const addLessonToSection = async (sectionId: string) => {
    const res = await fetch(`/api/v1/courses/${courseId}/lessons`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sectionId,
        title: 'Untitled Lesson',
        lessonType: 'rich_text',
        isPublished: true,
        contentJson: { markdown: 'Start authoring your lesson content here.' },
      }),
    });
    const d = await res.json();
    if (res.ok && d.lesson) {
      await load();
      setSelectedLesson({ ...d.lesson });
    }
  };

  const deleteLesson = async (lessonId: string) => {
    await fetch(`/api/v1/courses/${courseId}/lessons?lessonId=${lessonId}`, { method: 'DELETE' });
    setSelectedLesson(null);
    load();
  };

  const handleLessonDragEnd = async (sectionId: string, event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const sec = sections.find((s) => s.id === sectionId);
    if (!sec) return;
    const oldIdx = sec.lessons.findIndex((l) => l.id === active.id);
    const newIdx = sec.lessons.findIndex((l) => l.id === over.id);
    if (oldIdx === -1 || newIdx === -1) return;

    const reordered = arrayMove(sec.lessons, oldIdx, newIdx);
    setSections((prev) => prev.map((s) => (s.id === sectionId ? { ...s, lessons: reordered } : s)));
    await fetch(`/api/v1/courses/${courseId}/lessons`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sectionId, orderedIds: reordered.map((l) => l.id) }),
    });
  };

  const toggleCoursePublish = async () => {
    if (!course) return;
    const nextStatus = course.status === 'published' ? 'draft' : 'published';
    const res = await fetch(`/api/v1/courses/${courseId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: nextStatus }),
    });
    if (res.ok) {
      setCourse({ ...course, status: nextStatus });
      toast({ title: `Course ${nextStatus}`, variant: 'success' });
    }
  };

  const uploadMediaForLesson = async (file: File, fieldKey: string) => {
    if (!selectedLesson) return;
    const fd = new FormData();
    fd.append('file', file);
    const res = await fetch('/api/v1/files', { method: 'POST', body: fd });
    const d = await res.json();
    if (res.ok) {
      updateSelected({ contentJson: { ...selectedLesson.contentJson, [fieldKey]: d.file.url } });
      toast({ title: `Uploaded ${d.file.originalName}`, variant: 'success' });
    } else {
      toast({ title: 'Upload failed', description: d.error, variant: 'error' });
    }
  };

  const saveReusableBlock = async () => {
    if (!selectedLesson) return;
    const res = await fetch('/api/v1/content-blocks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: selectedLesson.title,
        blockType: selectedLesson.lessonType,
        contentJson: selectedLesson.contentJson,
      }),
    });
    if (res.ok) {
      toast({ title: 'Saved to reusable content blocks', variant: 'success' });
      load();
    }
  };

  if (error) return <ErrorState description={error} onRetry={load} />;
  if (!course) return <PageSkeleton />;

  return (
    <div className="space-y-5">
      <PageHeader
        title={`Course Studio: ${course.title}`}
        description={`${course.code} · Drag lessons to reorder, author content with autosave, and preview as a student.`}
        actions={
          <>
            <Badge variant={saveState === 'saved' ? 'success' : saveState === 'saving' ? 'info' : 'warning'}>
              {saveState === 'saved' ? (
                <>
                  <Check className="h-3 w-3" /> Saved
                </>
              ) : saveState === 'saving' ? (
                'Saving...'
              ) : (
                'Unsaved changes'
              )}
            </Badge>
            <Link
              href={`/learn/courses/${course.id}?preview=student`}
              className="inline-flex h-8 items-center gap-1.5 rounded-[var(--acedra-radius-sm)] border border-[var(--acedra-border)] bg-[var(--acedra-surface)] px-3 text-xs font-medium hover:bg-[var(--acedra-surface-subtle)]"
            >
              <Eye className="h-3.5 w-3.5" />
              Preview as Student
            </Link>
            <Button size="sm" variant={course.status === 'published' ? 'outline' : 'primary'} onClick={toggleCoursePublish}>
              {course.status === 'published' ? 'Unpublish' : 'Publish Course'}
            </Button>
          </>
        }
      />

      <div className="grid gap-5 lg:grid-cols-[320px_1fr]">
        {/* Curriculum Tree */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--acedra-text-secondary)]">
              Curriculum Outline
            </h2>
            <Button variant="outline" size="sm" onClick={() => setNewSectionOpen(true)}>
              <Plus className="h-3.5 w-3.5" /> Module
            </Button>
          </div>

          {sections.map((sec) => (
            <Card key={sec.id}>
              <CardHeader className="px-3.5 py-2.5">
                <CardTitle className="text-xs truncate">{sec.title}</CardTitle>
                <Button variant="ghost" size="sm" onClick={() => addLessonToSection(sec.id)}>
                  <Plus className="h-3.5 w-3.5" /> Lesson
                </Button>
              </CardHeader>
              <CardContent className="p-2.5 space-y-1.5">
                <DndContext
                  sensors={sensors}
                  collisionDetection={closestCenter}
                  onDragEnd={(ev) => handleLessonDragEnd(sec.id, ev)}
                >
                  <SortableContext items={sec.lessons.map((l) => l.id)} strategy={verticalListSortingStrategy}>
                    {sec.lessons.map((les) => (
                      <SortableLessonRow
                        key={les.id}
                        lesson={les}
                        selected={selectedLesson?.id === les.id}
                        onSelect={() => setSelectedLesson(les)}
                      />
                    ))}
                  </SortableContext>
                </DndContext>
                {sec.lessons.length === 0 ? (
                  <p className="py-2 text-center text-[11px] text-[var(--acedra-text-muted)]">
                    No lessons yet. Click + Lesson.
                  </p>
                ) : null}
              </CardContent>
            </Card>
          ))}
        </div>

        {/* Lesson Editor */}
        {selectedLesson ? (
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Edit Lesson (v{selectedLesson.versionNumber})</CardTitle>
              </div>
              <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" onClick={saveReusableBlock}>
                  <BookmarkPlus className="h-3.5 w-3.5" />
                  Save Block
                </Button>
                <Button variant="outline" size="sm" onClick={() => persistLesson(selectedLesson, true)}>
                  <Save className="h-3.5 w-3.5" />
                  Save Version
                </Button>
                <Button variant="ghost" size="icon" onClick={() => deleteLesson(selectedLesson.id)} aria-label="Delete lesson">
                  <Trash2 className="h-4 w-4 text-[var(--acedra-error)]" />
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label="Lesson title" required>
                  <Input
                    value={selectedLesson.title}
                    onChange={(e) => updateSelected({ title: e.target.value })}
                  />
                </FormField>
                <FormField label="Activity / Content Type">
                  <Select
                    value={selectedLesson.lessonType}
                    onChange={(e) => updateSelected({ lessonType: e.target.value })}
                    options={LESSON_TYPE_OPTIONS}
                  />
                </FormField>
              </div>

              <div className="flex flex-wrap items-center gap-6 text-xs">
                <label className="flex items-center gap-2 cursor-pointer">
                  <Switch
                    aria-label="Published to learners"
                    checked={selectedLesson.isPublished}
                    onCheckedChange={(v) => updateSelected({ isPublished: v })}
                  />
                  Published to learners
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <Checkbox
                    checked={selectedLesson.isRequired}
                    onCheckedChange={(v) => updateSelected({ isRequired: Boolean(v) })}
                  />
                  Required for completion
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <Checkbox
                    checked={selectedLesson.allowDownload}
                    onCheckedChange={(v) => updateSelected({ allowDownload: Boolean(v) })}
                  />
                  Allow download
                </label>
              </div>

              {selectedLesson.lessonType === 'rich_text' ||
              selectedLesson.lessonType === 'interactive' ||
              selectedLesson.lessonType === 'discussion' ? (
                <FormField label="Lesson Content (Markdown / Prose)">
                  <Textarea
                    rows={10}
                    value={String(selectedLesson.contentJson.markdown ?? '')}
                    onChange={(e) =>
                      updateSelected({
                        contentJson: { ...selectedLesson.contentJson, markdown: e.target.value },
                      })
                    }
                  />
                </FormField>
              ) : null}

              {(selectedLesson.lessonType === 'video' || selectedLesson.lessonType === 'audio') && (
                <div className="space-y-3">
                  <FormField label="Media URL (or upload below)">
                    <Input
                      value={String(selectedLesson.contentJson.url ?? '')}
                      onChange={(e) =>
                        updateSelected({ contentJson: { ...selectedLesson.contentJson, url: e.target.value } })
                      }
                      placeholder="https://... or /api/v1/files/..."
                    />
                  </FormField>
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded border border-[var(--acedra-border)] px-3 py-1.5 text-xs hover:bg-[var(--acedra-surface-subtle)]">
                    <Upload className="h-3.5 w-3.5" />
                    Upload Media File
                    <input
                      type="file"
                      className="hidden"
                      onChange={(e) => e.target.files?.[0] && uploadMediaForLesson(e.target.files[0], 'url')}
                    />
                  </label>
                  <FormField label="Transcript">
                    <Textarea
                      rows={4}
                      value={String(selectedLesson.contentJson.transcript ?? '')}
                      onChange={(e) =>
                        updateSelected({
                          contentJson: { ...selectedLesson.contentJson, transcript: e.target.value },
                        })
                      }
                    />
                  </FormField>
                </div>
              )}

              {(selectedLesson.lessonType === 'pdf' ||
                selectedLesson.lessonType === 'presentation' ||
                selectedLesson.lessonType === 'resource') && (
                <div className="space-y-3">
                  <FormField label="Document / Resource URL">
                    <Input
                      value={String(selectedLesson.contentJson.fileUrl ?? '')}
                      onChange={(e) =>
                        updateSelected({ contentJson: { ...selectedLesson.contentJson, fileUrl: e.target.value } })
                      }
                    />
                  </FormField>
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded border border-[var(--acedra-border)] px-3 py-1.5 text-xs hover:bg-[var(--acedra-surface-subtle)]">
                    <Upload className="h-3.5 w-3.5" />
                    Upload File
                    <input
                      type="file"
                      className="hidden"
                      onChange={(e) => e.target.files?.[0] && uploadMediaForLesson(e.target.files[0], 'fileUrl')}
                    />
                  </label>
                </div>
              )}

              {(selectedLesson.lessonType === 'external_link' ||
                selectedLesson.lessonType === 'live_session' ||
                selectedLesson.lessonType === 'embed' ||
                selectedLesson.lessonType === 'scorm' ||
                selectedLesson.lessonType === 'lti') && (
                <div className="space-y-3">
                  <FormField label="Target / Launch / Embed URL">
                    <Input
                      value={String(selectedLesson.contentJson.url ?? '')}
                      onChange={(e) =>
                        updateSelected({ contentJson: { ...selectedLesson.contentJson, url: e.target.value } })
                      }
                      placeholder="https://..."
                    />
                  </FormField>
                  <FormField label="Summary / Instructions">
                    <Textarea
                      rows={3}
                      value={String(selectedLesson.contentJson.summary ?? '')}
                      onChange={(e) =>
                        updateSelected({ contentJson: { ...selectedLesson.contentJson, summary: e.target.value } })
                      }
                    />
                  </FormField>
                </div>
              )}

              {blocks.length > 0 ? (
                <div className="border-t border-[var(--acedra-border)] pt-3">
                  <FormField label="Insert Reusable Content Block">
                    <Select
                      value=""
                      onChange={(e) => {
                        const b = blocks.find((bl) => bl.id === e.target.value);
                        if (b) updateSelected({ contentJson: { ...b.contentJson } });
                      }}
                      options={[
                        { value: '', label: 'Select a saved block to apply...' },
                        ...blocks.map((b) => ({ value: b.id, label: `${b.title} (${b.blockType})` })),
                      ]}
                    />
                  </FormField>
                </div>
              ) : null}
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardContent className="py-12 text-center text-xs text-[var(--acedra-text-secondary)]">
              Select a lesson from the left outline or add a new lesson to begin authoring.
            </CardContent>
          </Card>
        )}
      </div>

      <Dialog open={newSectionOpen} onOpenChange={setNewSectionOpen}>
        <DialogContent title="Add Course Module">
          <form onSubmit={handleCreateSection} className="space-y-4">
            <FormField label="Module title" required>
              <Input value={newSectionTitle} onChange={(e) => setNewSectionTitle(e.target.value)} required />
            </FormField>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setNewSectionOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">Add Module</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
