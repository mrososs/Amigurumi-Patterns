import { emailOutbox } from '@amigurumi/database';
import type { AppConfig } from '../config/config.ts';
import type { Db } from '../db/client.ts';
import { nowIso, uuidv7 } from '../utils/ids.ts';

export interface OutgoingEmail {
  to: string;
  subject: string;
  body: string;
}

export type EmailResult = 'outbox' | 'sent' | 'blocked' | 'failed';

const RESEND_URL = 'https://api.resend.com/emails';

/**
 * Email delivery boundary.
 *
 * - `EMAIL_MODE=outbox` (default everywhere until approved): the message is written to `email_outbox` and nothing leaves
 *   Cloudflare.
 * - `EMAIL_MODE=resend` with `EMAIL_DELIVERY_ENABLED=false`: still the outbox. The adapter exists but is switched off.
 * - `EMAIL_MODE=resend` with `EMAIL_DELIVERY_ENABLED=true`: sent through Resend. Outside production the recipient must match
 *   `EMAIL_ALLOWED_RECIPIENTS` (exact addresses or `@domain` suffixes); anything else is blocked, not sent.
 *
 * A provider failure never fails the caller (registration must not break because email is down) and never logs the message
 * or the address: only the outcome.
 */
export async function sendEmail(
  db: Db,
  config: AppConfig,
  message: OutgoingEmail,
  fetcher: typeof fetch = fetch,
): Promise<EmailResult> {
  if (config.emailMode !== 'resend' || !config.emailDeliveryEnabled) {
    await db.insert(emailOutbox).values({
      id: uuidv7(),
      to: message.to,
      subject: message.subject,
      body: message.body,
      createdAt: nowIso(),
    });
    log('email_queued', { mode: config.emailMode });
    return 'outbox';
  }

  if (
    config.environment !== 'production' &&
    !isAllowedRecipient(message.to, config.emailAllowedRecipients)
  ) {
    log('email_blocked', { reason: 'recipient_not_allowed' });
    return 'blocked';
  }

  try {
    const response = await fetcher(RESEND_URL, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${config.resendApiKey ?? ''}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        from: config.emailFrom,
        to: [message.to],
        subject: message.subject,
        text: message.body,
      }),
    });
    log(response.ok ? 'email_sent' : 'email_failed', { status: response.status });
    return response.ok ? 'sent' : 'failed';
  } catch {
    log('email_failed', { status: 0 });
    return 'failed';
  }
}

export function isAllowedRecipient(address: string, allowList: string[]): boolean {
  const lower = address.trim().toLowerCase();
  return allowList.some((entry) => {
    const rule = entry.trim().toLowerCase();
    return rule.startsWith('@') ? lower.endsWith(rule) : lower === rule;
  });
}

function log(msg: string, extra: Record<string, unknown>): void {
  console.log(JSON.stringify({ level: 'info', msg, ...extra }));
}
