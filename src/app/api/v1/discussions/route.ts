import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { and, asc, desc, eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { courses, discussionPosts, discussions, users } from '@/server/db/schema';
import { requireAuth, requirePermission, resolveTargetInstitutionId } from '@/server/auth/rbac';
import { recordLearningEvent } from '@/server/audit/logger';
import { requireModuleEnabled } from '@/server/modules/registry';

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;

  const target = resolveTargetInstitutionId(auth.session);
  if (!target.ok) return target.response;

  const modBlocked = await requireModuleEnabled(target.institutionId, 'discussions');
  if (modBlocked) return modBlocked;

  const courseId = req.nextUrl.searchParams.get('courseId');
  const db = getDb();

  const [threads, posts, instCourses] = await Promise.all([
    db
      .select({
        discussion: discussions,
        authorName: users.displayName,
      })
      .from(discussions)
      .innerJoin(users, eq(discussions.authorId, users.id))
      .where(
        courseId
          ? and(eq(discussions.institutionId, target.institutionId), eq(discussions.courseId, courseId))
          : eq(discussions.institutionId, target.institutionId),
      )
      .orderBy(desc(discussions.isPinned), desc(discussions.createdAt)),
    db
      .select({
        post: discussionPosts,
        authorName: users.displayName,
      })
      .from(discussionPosts)
      .innerJoin(users, eq(discussionPosts.authorId, users.id))
      .where(eq(discussionPosts.institutionId, target.institutionId))
      .orderBy(asc(discussionPosts.createdAt)),
    db.select({ id: courses.id, title: courses.title, code: courses.code }).from(courses).where(eq(courses.institutionId, target.institutionId)),
  ]);

  const courseMap = new Map(instCourses.map((c) => [c.id, c]));

  return NextResponse.json({
    discussions: threads.map((t) => ({
      ...t.discussion,
      authorName: t.authorName,
      course: t.discussion.courseId ? courseMap.get(t.discussion.courseId) ?? null : null,
      posts: posts
        .filter((p) => p.post.discussionId === t.discussion.id && !p.post.isModeratedHidden)
        .map((p) => ({ ...p.post, authorName: p.authorName })),
    })),
  });
}

const postSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('thread'),
    courseId: z.string().uuid().nullable().optional(),
    title: z.string().min(2).max(160),
    body: z.string().min(1).max(10000),
    forumType: z.enum(['course', 'group', 'class']).default('course'),
  }),
  z.object({
    kind: z.literal('reply'),
    discussionId: z.string().uuid(),
    body: z.string().min(1).max(10000),
  }),
]);

export async function POST(req: NextRequest) {
  const auth = await requirePermission(req, 'discussions.post');
  if (!auth.ok) return auth.response;

  const target = resolveTargetInstitutionId(auth.session);
  if (!target.ok) return target.response;

  const modBlocked = await requireModuleEnabled(target.institutionId, 'discussions');
  if (modBlocked) return modBlocked;

  const body = await req.json().catch(() => null);
  const parsed = postSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: 'Invalid discussion payload' }, { status: 400 });

  const db = getDb();
  if (parsed.data.kind === 'thread') {
    if (parsed.data.courseId) {
      const [course] = await db
        .select({ id: courses.id })
        .from(courses)
        .where(and(eq(courses.id, parsed.data.courseId), eq(courses.institutionId, target.institutionId)))
        .limit(1);
      if (!course) return NextResponse.json({ error: 'Course not found in this institution' }, { status: 404 });
    }
    const [created] = await db
      .insert(discussions)
      .values({
        institutionId: target.institutionId,
        courseId: parsed.data.courseId ?? null,
        title: parsed.data.title.trim(),
        body: parsed.data.body.trim(),
        forumType: parsed.data.forumType,
        authorId: auth.session.userId,
      })
      .returning();

    await recordLearningEvent({
      institutionId: target.institutionId,
      userId: auth.session.userId,
      courseId: parsed.data.courseId ?? null,
      eventType: 'discussion_posted',
      objectType: 'discussion',
      objectId: created!.id,
    });
    return NextResponse.json({ discussion: created }, { status: 201 });
  }

  const [thread] = await db
    .select()
    .from(discussions)
    .where(and(eq(discussions.id, parsed.data.discussionId), eq(discussions.institutionId, target.institutionId)))
    .limit(1);
  if (!thread) return NextResponse.json({ error: 'Thread not found' }, { status: 404 });
  if (thread.isLocked) return NextResponse.json({ error: 'This thread is locked' }, { status: 400 });

  const [reply] = await db
    .insert(discussionPosts)
    .values({
      institutionId: target.institutionId,
      discussionId: thread.id,
      authorId: auth.session.userId,
      body: parsed.data.body.trim(),
    })
    .returning();

  return NextResponse.json({ post: reply }, { status: 201 });
}

const moderateSchema = z.object({
  discussionId: z.string().uuid().optional(),
  postId: z.string().uuid().optional(),
  isPinned: z.boolean().optional(),
  isLocked: z.boolean().optional(),
  isModeratedHidden: z.boolean().optional(),
});

export async function PATCH(req: NextRequest) {
  const auth = await requirePermission(req, 'discussions.moderate');
  if (!auth.ok) return auth.response;

  const body = await req.json().catch(() => null);
  const parsed = moderateSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: 'Invalid moderation payload' }, { status: 400 });

  const db = getDb();
  if (parsed.data.discussionId) {
    await db
      .update(discussions)
      .set({
        ...(parsed.data.isPinned !== undefined ? { isPinned: parsed.data.isPinned } : {}),
        ...(parsed.data.isLocked !== undefined ? { isLocked: parsed.data.isLocked } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(discussions.id, parsed.data.discussionId), eq(discussions.institutionId, auth.institutionId!)));
  }

  if (parsed.data.postId && parsed.data.isModeratedHidden !== undefined) {
    await db
      .update(discussionPosts)
      .set({ isModeratedHidden: parsed.data.isModeratedHidden })
      .where(and(eq(discussionPosts.id, parsed.data.postId), eq(discussionPosts.institutionId, auth.institutionId!)));
  }

  return NextResponse.json({ ok: true });
}
