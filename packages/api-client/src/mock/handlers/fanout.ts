import type { Notification } from '@amigurumi/contracts';
import type { MockDb } from '../db.ts';

interface FanOut {
  kind: Notification['kind'];
  title: string;
  body: string;
  patternId: string | null;
  /** Which readers get it: everyone, or only one language. */
  audience: 'all' | 'ar' | 'en';
}

/**
 * Creates the per-reader inbox rows a broadcast or a newly published pattern would produce.
 * Respects each reader's notification toggles and skips suspended or deleted accounts.
 */
export function fanOut(db: MockDb, now: Date, message: FanOut): number {
  let delivered = 0;
  for (const user of db.users.values()) {
    if (user.status !== 'active') continue;
    if (message.audience !== 'all' && user.locale !== message.audience) continue;
    const prefs = db.notificationPrefs.get(user.id);
    if (prefs) {
      if (message.kind === 'new-pattern' && !prefs.newPatterns) continue;
      if (message.kind === 'announcement' && !prefs.announcements) continue;
    }
    db.notifications.push({
      id: db.nextId(),
      userId: user.id,
      kind: message.kind,
      title: message.title.slice(0, 120),
      body: message.body.slice(0, 400),
      patternId: message.patternId,
      readAt: null,
      createdAt: now.toISOString(),
    });
    delivered += 1;
  }
  return delivered;
}
