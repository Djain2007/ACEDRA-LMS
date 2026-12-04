import { and, eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import {
  brandingConfigs,
  emailConfigs,
  emailDeliveryLogs,
  emailNotificationPolicies,
  emailTemplates,
  institutions,
} from '@/server/db/schema';
import { isModuleEnabled } from '@/server/modules/registry';
import { enqueueJob, processPendingJobs, registerJobHandler } from '@/server/jobs/queue';
import { sendViaInstitutionProvider } from './provider';
import { ensureInstitutionEmailDefaults, renderEmailTemplate } from './templates';

const EMAIL_JOB_TYPE = 'email.deliver';
let handlerRegistered = false;

export async function executeEmailDeliveryByLogId(logId: string): Promise<{
  status: string;
  messageId?: string;
  error?: string;
}> {
  const db = getDb();
  const [log] = await db
    .select()
    .from(emailDeliveryLogs)
    .where(eq(emailDeliveryLogs.id, logId))
    .limit(1);

  if (!log) return { status: 'not_found' };
  const payload = log.payloadJson as { html?: string; text?: string };

  const attempt = log.attemptCount + 1;
  const result = await sendViaInstitutionProvider(log.institutionId, {
    to: log.recipientEmail,
    subject: log.subject,
    text: payload.text ?? log.subject,
    html: payload.html,
  });

  if (result.accepted) {
    await db
      .update(emailDeliveryLogs)
      .set({
        status: 'sent',
        attemptCount: attempt,
        providerMessageId: result.messageId,
        errorDetails: null,
        sentAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(emailDeliveryLogs.id, log.id));
    return { status: 'sent', messageId: result.messageId };
  }

  const finalStatus = attempt >= 3 ? 'failed' : 'retrying';
  await db
    .update(emailDeliveryLogs)
    .set({
      status: finalStatus,
      attemptCount: attempt,
      errorDetails: result.error ?? result.response,
      updatedAt: new Date(),
    })
    .where(eq(emailDeliveryLogs.id, log.id));

  if (finalStatus === 'retrying') {
    throw new Error(result.error ?? 'Transient SMTP failure; scheduled for retry');
  }
  return { status: finalStatus, error: result.error };
}

export function ensureEmailJobHandlerRegistered() {
  if (handlerRegistered) return;
  registerJobHandler(EMAIL_JOB_TYPE, async (payload) => {
    const logId = typeof payload.logId === 'string' ? payload.logId : '';
    if (!logId) return;
    await executeEmailDeliveryByLogId(logId);
  });
  handlerRegistered = true;
}

ensureEmailJobHandlerRegistered();

export async function dispatchNotificationEmail(params: {
  institutionId: string;
  eventKey: string;
  recipientEmail: string;
  courseId?: string | null;
  variables: Record<string, string | number | undefined | null>;
  idempotencyKey?: string;
  deferProcessing?: boolean;
}): Promise<{
  queued: boolean;
  deduplicated?: boolean;
  skipped?: boolean;
  reason?: string;
  logId?: string;
  status?: string;
}> {
  ensureEmailJobHandlerRegistered();
  const db = getDb();

  if (!(await isModuleEnabled(params.institutionId, 'email_notifications'))) {
    return { queued: false, skipped: true, reason: 'Email Notifications module disabled' };
  }

  await ensureInstitutionEmailDefaults(params.institutionId);

  const [policy] = await db
    .select()
    .from(emailNotificationPolicies)
    .where(
      and(
        eq(emailNotificationPolicies.institutionId, params.institutionId),
        eq(emailNotificationPolicies.eventKey, params.eventKey),
      ),
    )
    .limit(1);

  if (policy && !policy.isMandatory && (!policy.enabled || !policy.emailEnabled)) {
    return { queued: false, skipped: true, reason: 'Notification policy disabled for event' };
  }

  if (params.idempotencyKey) {
    const [existing] = await db
      .select({ id: emailDeliveryLogs.id, status: emailDeliveryLogs.status })
      .from(emailDeliveryLogs)
      .where(
        and(
          eq(emailDeliveryLogs.institutionId, params.institutionId),
          eq(emailDeliveryLogs.idempotencyKey, params.idempotencyKey),
        ),
      )
      .limit(1);
    if (existing) {
      return { queued: false, deduplicated: true, logId: existing.id, status: existing.status };
    }
  }

  const [tpl, inst, branding, emailCfg] = await Promise.all([
    db
      .select()
      .from(emailTemplates)
      .where(
        and(
          eq(emailTemplates.institutionId, params.institutionId),
          eq(emailTemplates.templateKey, params.eventKey),
          eq(emailTemplates.language, 'en'),
        ),
      )
      .limit(1),
    db.select({ name: institutions.name }).from(institutions).where(eq(institutions.id, params.institutionId)).limit(1),
    db.select().from(brandingConfigs).where(eq(brandingConfigs.institutionId, params.institutionId)).limit(1),
    db.select().from(emailConfigs).where(eq(emailConfigs.institutionId, params.institutionId)).limit(1),
  ]);

  const templateRow = tpl[0];
  const rendered = renderEmailTemplate({
    eventKey: params.eventKey,
    subject: templateRow?.subject ?? `[${inst[0]?.name ?? 'Acedra'}] Notification`,
    htmlBody: templateRow?.htmlBody ?? '<p>{{institutionName}} notification</p>',
    textBody: templateRow?.textBody ?? '{{institutionName}} notification',
    variables: {
      institutionName: branding[0]?.displayName ?? inst[0]?.name ?? 'Acedra LMS',
      recipientEmail: params.recipientEmail,
      ...params.variables,
    },
    branding: {
      institutionName: branding[0]?.displayName ?? inst[0]?.name,
      primaryColor: branding[0]?.primaryColor,
      headerHtml: branding[0]?.emailHeaderHtml,
      footerText: emailCfg[0]?.defaultFooter ?? branding[0]?.footerText,
    },
  });

  const [logRow] = await db
    .insert(emailDeliveryLogs)
    .values({
      institutionId: params.institutionId,
      eventKey: params.eventKey,
      idempotencyKey: params.idempotencyKey ?? null,
      recipientEmail: params.recipientEmail,
      courseId: params.courseId ?? null,
      subject: rendered.subject,
      status: 'queued',
      attemptCount: 0,
      payloadJson: {
        html: rendered.html,
        text: rendered.text,
      },
    })
    .returning();

  await enqueueJob({
    institutionId: params.institutionId,
    jobType: EMAIL_JOB_TYPE,
    payload: { logId: logRow!.id },
  });

  if (!params.deferProcessing) {
    await processPendingJobs(5);
  }

  const [latest] = await db
    .select({ status: emailDeliveryLogs.status })
    .from(emailDeliveryLogs)
    .where(eq(emailDeliveryLogs.id, logRow!.id))
    .limit(1);

  return {
    queued: true,
    logId: logRow!.id,
    status: latest?.status ?? 'queued',
  };
}

export async function retryEmailDelivery(institutionId: string, logId: string) {
  ensureEmailJobHandlerRegistered();
  const db = getDb();
  const [existing] = await db
    .select()
    .from(emailDeliveryLogs)
    .where(and(eq(emailDeliveryLogs.id, logId), eq(emailDeliveryLogs.institutionId, institutionId)))
    .limit(1);

  if (!existing) return null;

  await db
    .update(emailDeliveryLogs)
    .set({ status: 'queued', updatedAt: new Date() })
    .where(eq(emailDeliveryLogs.id, existing.id));

  await enqueueJob({
    institutionId,
    jobType: EMAIL_JOB_TYPE,
    payload: { logId: existing.id },
  });

  await processPendingJobs(3);

  const [updated] = await db
    .select()
    .from(emailDeliveryLogs)
    .where(eq(emailDeliveryLogs.id, existing.id))
    .limit(1);

  return updated ?? null;
}
