import { sendViaInstitutionProvider } from './provider';

export interface SendMailOptions {
  institutionId?: string | null;
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export async function sendMail(options: SendMailOptions): Promise<{
  delivered: boolean;
  mode: string;
  messageId?: string;
  error?: string;
}> {
  const result = await sendViaInstitutionProvider(options.institutionId, {
    to: options.to,
    subject: options.subject,
    text: options.text,
    html: options.html,
  });

  return {
    delivered: result.accepted,
    mode: result.providerType,
    messageId: result.messageId || undefined,
    error: result.error,
  };
}
