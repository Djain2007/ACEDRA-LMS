import { getDb } from '@/server/db';
import { auditLogs, learningEvents } from '@/server/db/schema';

export async function recordAuditLog(params: {
  institutionId?: string | null;
  actorUserId?: string | null;
  action: string;
  targetType: string;
  targetId?: string | null;
  ipAddress?: string | null;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  try {
    const db = getDb();
    await db.insert(auditLogs).values({
      institutionId: params.institutionId ?? null,
      actorUserId: params.actorUserId ?? null,
      action: params.action,
      targetType: params.targetType,
      targetId: params.targetId ?? null,
      ipAddress: params.ipAddress ?? null,
      metadataJson: params.metadata ?? {},
    });
  } catch (err) {
    console.error('Failed to record audit log:', err);
  }
}

export async function recordLearningEvent(params: {
  institutionId: string;
  userId: string;
  courseId?: string | null;
  eventType:
    | 'lesson_viewed'
    | 'lesson_completed'
    | 'assignment_submitted'
    | 'quiz_attempted'
    | 'discussion_posted'
    | 'attendance_marked'
    | 'certificate_issued';
  objectType: string;
  objectId: string;
  payload?: Record<string, unknown>;
}): Promise<void> {
  try {
    const db = getDb();
    await db.insert(learningEvents).values({
      institutionId: params.institutionId,
      userId: params.userId,
      courseId: params.courseId ?? null,
      eventType: params.eventType,
      objectType: params.objectType,
      objectId: params.objectId,
      payloadJson: params.payload ?? {},
    });
  } catch (err) {
    console.error('Failed to record learning event:', err);
  }
}
