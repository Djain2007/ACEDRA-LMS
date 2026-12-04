import nodemailer from 'nodemailer';
import { and, eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { emailConfigs, integrations } from '@/server/db/schema';
import { decryptSecret } from '@/server/auth/crypto';

export interface SmtpRuntimeConfig {
  providerType: 'smtp' | 'console';
  host?: string | null;
  port: number;
  authMethod: string;
  username?: string | null;
  password?: string | null;
  securityMode: 'starttls' | 'tls' | 'none';
  timeoutMs: number;
  senderEmail: string;
  senderName: string;
  replyToEmail?: string | null;
  defaultFooter?: string | null;
  defaultLanguage: string;
  enabled: boolean;
}

export async function resolveInstitutionSmtpConfig(institutionId?: string | null): Promise<SmtpRuntimeConfig> {
  if (institutionId) {
    const db = getDb();
    const [row] = await db
      .select()
      .from(emailConfigs)
      .where(eq(emailConfigs.institutionId, institutionId))
      .limit(1);

    if (row) {
      let decryptedPassword: string | null = null;
      if (row.passwordEncrypted) {
        try {
          decryptedPassword = decryptSecret(row.passwordEncrypted);
        } catch {
          decryptedPassword = null;
        }
      }
      return {
        providerType: row.enabled && row.providerType === 'smtp' && row.host ? 'smtp' : 'console',
        host: row.host,
        port: row.port,
        authMethod: row.authMethod,
        username: row.username,
        password: decryptedPassword,
        securityMode: (row.securityMode as 'starttls' | 'tls' | 'none') ?? 'starttls',
        timeoutMs: row.timeoutMs,
        senderEmail: row.senderEmail ?? process.env.ACEDRA_SMTP_FROM ?? 'noreply@acedra.local',
        senderName: row.senderName ?? 'Acedra LMS',
        replyToEmail: row.replyToEmail,
        defaultFooter: row.defaultFooter,
        defaultLanguage: row.defaultLanguage,
        enabled: row.enabled,
      };
    }

    // Legacy fallback: Phase 1 integrations table
    const [legacy] = await db
      .select()
      .from(integrations)
      .where(and(eq(integrations.institutionId, institutionId), eq(integrations.integrationType, 'smtp')))
      .limit(1);

    if (legacy && legacy.integrationType === 'smtp' && legacy.enabled) {
      const cfg = legacy.configJson as { host?: string; port?: number; user?: string; from?: string };
      let pass: string | null = null;
      if (legacy.secretsEncrypted) {
        try {
          const parsed = JSON.parse(decryptSecret(legacy.secretsEncrypted)) as { pass?: string };
          pass = parsed.pass ?? null;
        } catch {
          pass = null;
        }
      }
      if (cfg.host) {
        return {
          providerType: 'smtp',
          host: cfg.host,
          port: cfg.port ?? 587,
          authMethod: 'login',
          username: cfg.user ?? null,
          password: pass,
          securityMode: cfg.port === 465 ? 'tls' : 'starttls',
          timeoutMs: 10000,
          senderEmail: cfg.from ?? 'noreply@acedra.local',
          senderName: 'Acedra LMS',
          defaultLanguage: 'en',
          enabled: true,
        };
      }
    }
  }

  // Env fallback
  if (process.env.ACEDRA_SMTP_HOST) {
    const port = Number(process.env.ACEDRA_SMTP_PORT ?? '587') || 587;
    return {
      providerType: 'smtp',
      host: process.env.ACEDRA_SMTP_HOST,
      port,
      authMethod: 'login',
      username: process.env.ACEDRA_SMTP_USER ?? null,
      password: process.env.ACEDRA_SMTP_PASS ?? null,
      securityMode: port === 465 ? 'tls' : 'starttls',
      timeoutMs: 10000,
      senderEmail: process.env.ACEDRA_SMTP_FROM ?? 'noreply@acedra.local',
      senderName: 'Acedra LMS',
      defaultLanguage: 'en',
      enabled: true,
    };
  }

  return {
    providerType: 'console',
    port: 587,
    authMethod: 'login',
    securityMode: 'starttls',
    timeoutMs: 10000,
    senderEmail: process.env.ACEDRA_SMTP_FROM ?? 'noreply@acedra.local',
    senderName: 'Acedra LMS',
    defaultLanguage: 'en',
    enabled: false,
  };
}

function buildTransport(cfg: SmtpRuntimeConfig) {
  return nodemailer.createTransport({
    host: cfg.host!,
    port: cfg.port,
    secure: cfg.securityMode === 'tls',
    requireTLS: cfg.securityMode === 'starttls',
    connectionTimeout: cfg.timeoutMs,
    greetingTimeout: cfg.timeoutMs,
    auth:
      cfg.authMethod !== 'none' && cfg.username
        ? {
            user: cfg.username,
            pass: cfg.password ?? '',
          }
        : undefined,
  });
}

export async function verifySmtpConnection(cfg: SmtpRuntimeConfig): Promise<{
  verified: boolean;
  message: string;
  error?: string;
}> {
  if (!cfg.host) {
    return {
      verified: false,
      message: 'SMTP host is not configured. Operating in Console capture mode.',
      error: 'Missing SMTP host',
    };
  }

  try {
    const transport = buildTransport(cfg);
    await transport.verify();
    return {
      verified: true,
      message: `SMTP handshake verified with ${cfg.host}:${cfg.port} (${cfg.securityMode.toUpperCase()}).`,
    };
  } catch (err) {
    return {
      verified: false,
      message: `SMTP verification failed for ${cfg.host}:${cfg.port}`,
      error: err instanceof Error ? err.message : 'Connection error',
    };
  }
}

export interface EmailSendResult {
  accepted: boolean;
  providerType: 'smtp' | 'console';
  messageId: string;
  response: string;
  error?: string;
}

export async function sendViaInstitutionProvider(
  institutionId: string | null | undefined,
  payload: {
    to: string;
    subject: string;
    text: string;
    html?: string;
  },
  overrideConfig?: SmtpRuntimeConfig,
): Promise<EmailSendResult> {
  const cfg = overrideConfig ?? (await resolveInstitutionSmtpConfig(institutionId));

  if (cfg.providerType !== 'smtp' || !cfg.host) {
    const messageId = `console-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    console.info('[Acedra Console Mailer]', {
      institutionId: institutionId ?? 'global',
      from: `${cfg.senderName} <${cfg.senderEmail}>`,
      to: payload.to,
      subject: payload.subject,
      messageId,
    });
    return {
      accepted: true,
      providerType: 'console',
      messageId,
      response: 'Captured by local console mailer (SMTP server not enabled).',
    };
  }

  try {
    const transporter = buildTransport(cfg);
    const info = await transporter.sendMail({
      from: `"${cfg.senderName.replace(/"/g, '')}" <${cfg.senderEmail}>`,
      to: payload.to,
      replyTo: cfg.replyToEmail ?? undefined,
      subject: payload.subject,
      text: payload.text,
      html: payload.html,
    });

    return {
      accepted: true,
      providerType: 'smtp',
      messageId: info.messageId || `smtp-${Date.now()}`,
      response: typeof info.response === 'string' ? info.response : 'Accepted by SMTP relay',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'SMTP delivery failed';
    return {
      accepted: false,
      providerType: 'smtp',
      messageId: '',
      response: msg,
      error: msg,
    };
  }
}
