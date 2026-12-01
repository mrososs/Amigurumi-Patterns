import type { MockDb, StoredUser } from '../db.ts';
import { recordMail } from '../mailbox.ts';

const TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

/**
 * Issues an email-verification token (earlier unused ones stop working) and "sends" it to the mailbox.
 * The token is at least 20 characters, as `VerifyEmailRequest` requires.
 */
export function issueVerification(db: MockDb, user: StoredUser, now: Date): string {
  for (const [token, entry] of db.verificationTokens) {
    if (entry.userId === user.id && !entry.used) db.verificationTokens.delete(token);
  }
  const token = `mock-verify-${user.id}-${db.nextToken()}`;
  db.verificationTokens.set(token, {
    userId: user.id,
    expiresAt: now.getTime() + TOKEN_TTL_MS,
    used: false,
  });
  recordMail({ to: user.email, kind: 'verify-email', token, sentAt: now.toISOString() });
  return token;
}
