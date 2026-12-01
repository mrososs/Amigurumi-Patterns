export type MockMailKind = 'verify-email' | 'reset-password';

export interface MockMail {
  to: string;
  kind: MockMailKind;
  /** The token the real email's link would carry. */
  token: string;
  sentAt: string;
}

const MAX_MAILS = 50;
const mails: MockMail[] = [];

/**
 * The mock has no email delivery. Instead of sending, it records what would have been sent, so a prototype screen can
 * show the token in a clearly labelled "prototype" hint and tests can finish the verification and reset flows.
 * Shared by every mock transport on the page; never persisted.
 */
export const MockMailbox = {
  /** Oldest first. */
  messages(): readonly MockMail[] {
    return [...mails];
  },
  /** The newest message of a kind for an address, if any. */
  latest(kind: MockMailKind, to: string): MockMail | undefined {
    const wanted = to.trim().toLowerCase();
    return [...mails].reverse().find((m) => m.kind === kind && m.to === wanted);
  },
  clear(): void {
    mails.length = 0;
  },
};

export function recordMail(mail: MockMail): void {
  mails.push({ ...mail, to: mail.to.trim().toLowerCase() });
  if (mails.length > MAX_MAILS) mails.splice(0, mails.length - MAX_MAILS);
}
