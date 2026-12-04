import { and, asc, eq, lte } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { backgroundJobs } from '@/server/db/schema';

export type JobHandler = (payload: Record<string, unknown>, institutionId: string | null) => Promise<void>;

const handlers = new Map<string, JobHandler>();

export function registerJobHandler(jobType: string, handler: JobHandler): void {
  handlers.set(jobType, handler);
}

export async function enqueueJob(params: {
  institutionId?: string | null;
  jobType: string;
  payload: Record<string, unknown>;
  runAfter?: Date;
}): Promise<string> {
  const db = getDb();
  const [job] = await db
    .insert(backgroundJobs)
    .values({
      institutionId: params.institutionId ?? null,
      jobType: params.jobType,
      payloadJson: params.payload,
      status: 'queued',
      runAfter: params.runAfter ?? new Date(),
    })
    .returning({ id: backgroundJobs.id });

  return job!.id;
}

export async function processPendingJobs(limit = 10): Promise<{ processed: number; failed: number }> {
  const db = getDb();
  const due = await db
    .select()
    .from(backgroundJobs)
    .where(and(eq(backgroundJobs.status, 'queued'), lte(backgroundJobs.runAfter, new Date())))
    .orderBy(asc(backgroundJobs.runAfter))
    .limit(limit);

  let processed = 0;
  let failed = 0;

  for (const job of due) {
    await db
      .update(backgroundJobs)
      .set({ status: 'running', attempts: job.attempts + 1 })
      .where(eq(backgroundJobs.id, job.id));

    const handler = handlers.get(job.jobType);
    if (!handler) {
      await db
        .update(backgroundJobs)
        .set({ status: 'completed', completedAt: new Date() })
        .where(eq(backgroundJobs.id, job.id));
      processed += 1;
      continue;
    }

    try {
      await handler(job.payloadJson, job.institutionId);
      await db
        .update(backgroundJobs)
        .set({ status: 'completed', completedAt: new Date() })
        .where(eq(backgroundJobs.id, job.id));
      processed += 1;
    } catch (err) {
      await db
        .update(backgroundJobs)
        .set({
          status: job.attempts + 1 >= 3 ? 'failed' : 'queued',
          lastError: err instanceof Error ? err.message : 'Unknown error',
          runAfter: new Date(Date.now() + 60_000),
        })
        .where(eq(backgroundJobs.id, job.id));
      failed += 1;
    }
  }

  return { processed, failed };
}
