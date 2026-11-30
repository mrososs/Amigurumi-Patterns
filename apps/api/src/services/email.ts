import { emailOutbox } from '@amigurumi/database';
import type { AppConfig } from '../config/config.ts';
import type { Db } from '../db/client.ts';
import { nowIso, uuidv7 } from '../utils/ids.ts';

export interface OutgoingEmail {
  to: string;
  subject: string;
  body: string;
}

/**
 * Email delivery boundary. Only the `outbox` adapter exists: messages are written to the `email_outbox` table
 * and nothing leaves Cloudflare. A real provider is deliberately NOT wired until the owner approves a provider
 * and an authorised test recipient (see docs/infrastructure/COST-ESTIMATE.md).
 */
export async function sendEmail(db: Db, config: AppConfig, message: OutgoingEmail): Promise<void> {
  if (config.emailMode !== 'outbox') {
    throw new Error('EMAIL_MODE=provider is not implemented yet');
  }
  await db
    .insert(emailOutbox)
    .values({ id: uuidv7(), ...mapRecipient(message), createdAt: nowIso() });
  // Log that a message was queued, never its content (it contains a one-time link).
  console.log(JSON.stringify({ level: 'info', msg: 'email_queued', mode: config.emailMode }));
}

function mapRecipient(message: OutgoingEmail) {
  return { to: message.to, subject: message.subject, body: message.body };
}
