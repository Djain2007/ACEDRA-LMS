import { beforeEach, describe, expect, it } from 'vitest';
import { initFreshTestDb, makeJsonRequest, extractSessionCookie } from './helpers';
import { POST as setupPost } from '@/app/api/v1/setup/route';
import { GET as emailConfigGet, PUT as emailConfigPut } from '@/app/api/v1/email/config/route';
import { POST as emailTestPost } from '@/app/api/v1/email/test/route';
import { GET as policiesGet, PATCH as policiesPatch } from '@/app/api/v1/email/policies/route';
import { GET as templatesGet, PUT as templatesPut, POST as templatesPost } from '@/app/api/v1/email/templates/route';
import { GET as logsGet } from '@/app/api/v1/email/logs/route';
import { POST as webhookPost } from '@/app/api/v1/email/webhooks/route';
import { dispatchNotificationEmail } from '@/server/email/dispatcher';

describe('Institutional Email, SMTP Config, Policies, Templates & Delivery Center', () => {
  let adminCookie = '';
  let instId = '';

  beforeEach(async () => {
    await initFreshTestDb();
    process.env.ACEDRA_EMAIL_WEBHOOK_SECRET = 'test-webhook-secret-value';

    const res = await setupPost(
      makeJsonRequest('/api/v1/setup', 'POST', {
        deploymentMode: 'single',
        institutionName: 'Mail Test University',
        institutionSlug: 'mail-u',
        adminDisplayName: 'Mail Admin',
        adminEmail: 'admin@mail-u.edu',
        adminPassword: 'StrongPassword123!',
      }),
    );
    const body = await res.json();
    instId = body.institution.id;
    adminCookie = extractSessionCookie(res);
  });

  it('encrypts SMTP passwords at rest and never leaks plaintext secrets via GET', async () => {
    const putRes = await emailConfigPut(
      makeJsonRequest(
        '/api/v1/email/config',
        'PUT',
        {
          providerType: 'smtp',
          host: 'smtp.example.org',
          port: 587,
          authMethod: 'login',
          username: 'mailer@mail-u.edu',
          password: 'super-secret-smtp-password',
          securityMode: 'starttls',
          senderEmail: 'noreply@mail-u.edu',
          senderName: 'Mail Test University',
          enabled: true,
        },
        adminCookie,
      ),
    );
    expect(putRes.status).toBe(200);
    expect((await putRes.json()).hasPassword).toBe(true);

    const getRes = await emailConfigGet(makeJsonRequest('/api/v1/email/config', 'GET', undefined, adminCookie));
    expect(getRes.status).toBe(200);
    const json = await getRes.json();
    expect(json.config.hasPassword).toBe(true);
    expect(json.config.password).toBeUndefined();
    expect(json.config.passwordEncrypted).toBeUndefined();
    expect(JSON.stringify(json)).not.toContain('super-secret-smtp-password');
  });

  it('enforces mandatory notification policies, variable allowlist, XSS escaping, idempotent queueing & webhook bounce tracking', async () => {
    const polRes = await policiesGet(makeJsonRequest('/api/v1/email/policies', 'GET', undefined, adminCookie));
    expect(polRes.status).toBe(200);
    const polBody = await polRes.json();
    expect(polBody.policies.length).toBeGreaterThanOrEqual(30);

    // Mandatory password_reset policy cannot be disabled
    const disableMandatory = await policiesPatch(
      makeJsonRequest(
        '/api/v1/email/policies',
        'PATCH',
        { eventKey: 'auth.password_reset', emailEnabled: false },
        adminCookie,
      ),
    );
    expect(disableMandatory.status).toBe(400);

    // Optional policy can be disabled
    const disableOpt = await policiesPatch(
      makeJsonRequest(
        '/api/v1/email/policies',
        'PATCH',
        { eventKey: 'enrollment.confirmed', emailEnabled: false },
        adminCookie,
      ),
    );
    expect(disableOpt.status).toBe(200);

    const suppressed = await dispatchNotificationEmail({
      institutionId: instId,
      eventKey: 'enrollment.confirmed',
      recipientEmail: 'learner@mail-u.edu',
      variables: { recipientName: 'Sam', courseTitle: 'Algorithms', courseCode: 'CS101' },
    });
    expect(suppressed.queued).toBe(false);
    expect(suppressed.skipped).toBe(true);

    // Template variable allowlist validation rejects unknown placeholders
    const badTpl = await templatesPut(
      makeJsonRequest(
        '/api/v1/email/templates',
        'PUT',
        {
          templateKey: 'certificate.issued',
          subject: 'Congrats {{unknownSecretVar}}',
          htmlBody: '<p>Hello {{recipientName}}</p>',
          textBody: 'Hello {{recipientName}}',
        },
        adminCookie,
      ),
    );
    expect(badTpl.status).toBe(400);

    // XSS in template variable values is HTML-escaped on preview/render
    const previewRes = await templatesPost(
      makeJsonRequest(
        '/api/v1/email/templates',
        'POST',
        {
          action: 'preview',
          templateKey: 'certificate.issued',
          variables: {
            recipientName: '<script>alert(1)</script>Pat',
            courseTitle: 'Distributed Systems',
            verificationCode: 'ACD-999',
          },
        },
        adminCookie,
      ),
    );
    expect(previewRes.status).toBe(200);
    const previewJson = await previewRes.json();
    expect(previewJson.rendered.html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;Pat');
    expect(previewJson.rendered.html).not.toContain('<script>alert(1)</script>');

    // Verify templates endpoint lists all seeded templates
    const tpls = await templatesGet(makeJsonRequest('/api/v1/email/templates', 'GET', undefined, adminCookie));
    expect((await tpls.json()).templates.length).toBeGreaterThanOrEqual(30);

    // Dispatch with idempotencyKey -> queued & sent via console capture once, deduplicated second time
    const firstSend = await dispatchNotificationEmail({
      institutionId: instId,
      eventKey: 'certificate.issued',
      recipientEmail: 'graduate@mail-u.edu',
      idempotencyKey: 'cert-issue-001',
      variables: {
        recipientName: 'Graduate One',
        courseTitle: 'Security Engineering',
        verificationCode: 'ACD-SEC-001',
        certificateUrl: 'https://mail-u.edu/verify/ACD-SEC-001',
      },
    });
    expect(firstSend.queued).toBe(true);
    expect(firstSend.status).toBe('sent');

    const dupSend = await dispatchNotificationEmail({
      institutionId: instId,
      eventKey: 'certificate.issued',
      recipientEmail: 'graduate@mail-u.edu',
      idempotencyKey: 'cert-issue-001',
      variables: { recipientName: 'Graduate One' },
    });
    expect(dupSend.queued).toBe(false);
    expect(dupSend.deduplicated).toBe(true);

    // Send console diagnostic test
    const testSend = await emailTestPost(
      makeJsonRequest('/api/v1/email/test', 'POST', { action: 'send_test', recipientEmail: 'diag@mail-u.edu' }, adminCookie),
    );
    expect(testSend.status).toBe(200);
    const testBody = await testSend.json();
    expect(testBody.accepted).toBe(true);
    expect(testBody.messageId).toBeTruthy();

    // Update status via authenticated bounce webhook
    const badWebhook = await webhookPost(
      makeJsonRequest('/api/v1/email/webhooks', 'POST', { providerMessageId: testBody.messageId, status: 'bounced' }),
    );
    expect(badWebhook.status).toBe(401);

    const okWebhook = await webhookPost(
      makeJsonRequest(
        '/api/v1/email/webhooks',
        'POST',
        { providerMessageId: testBody.messageId, status: 'bounced', reason: 'Mailbox does not exist' },
        undefined,
        { 'x-acedra-webhook-secret': 'test-webhook-secret-value' },
      ),
    );
    expect(okWebhook.status).toBe(200);

    const logsRes = await logsGet(makeJsonRequest('/api/v1/email/logs?status=bounced', 'GET', undefined, adminCookie));
    expect(logsRes.status).toBe(200);
    const logsJson = await logsRes.json();
    expect(logsJson.logs).toHaveLength(1);
    expect(logsJson.logs[0].errorDetails).toContain('Mailbox does not exist');
  });
});
