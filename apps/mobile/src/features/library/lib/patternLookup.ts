import type { MediaRef } from '@amigurumi/contracts';
import { isApiClientError } from '@amigurumi/api-client';

/** The little the notes and reminders lists need to name a pattern. */
export interface PatternBrief {
  id: string;
  title: string;
  locale: 'ar' | 'en';
  cover: MediaRef | null;
}

export type LookupEntry =
  | { state: 'loading' }
  | { state: 'ready'; pattern: PatternBrief }
  /** 404: unpublished, archived or removed. Cached: asking again will not change the answer soon. */
  | { state: 'unavailable' }
  /** Network, 429 or a server error. `attempts` counts the tries made; the reader can retry by hand. */
  | { state: 'failed'; attempts: number; rateLimited: boolean };

export interface PatternLookupOptions {
  fetchPattern: (id: string) => Promise<PatternBrief>;
  /** At most this many requests at a time, so a long notes list never storms the API. */
  concurrency?: number;
  /** Automatic tries for a rate-limited (429) answer. Other failures wait for a manual retry. */
  maxRateLimitRetries?: number;
  retryDelayMs?: (attempt: number) => number;
  onChange?: () => void;
}

export interface PatternLookup {
  request(ids: Iterable<string>): void;
  get(id: string): LookupEntry | undefined;
  /** Provide a title the app already knows (from the library lists): no request is made for it. */
  seed(pattern: PatternBrief): void;
  retry(id: string): void;
  /** Requests running right now (for tests and diagnostics). */
  readonly active: number;
}

/**
 * Lazy, de-duplicated pattern titles for "My notes". Notes lists carry only a pattern id, so titles are looked up
 * with `getPattern`, each id at most once (successes and 404s are cached), at most `concurrency` at a time. A 404 marks the
 * pattern unavailable; a 429 is retried a few times with back-off; anything else is shown as "title unavailable"
 * with a manual retry. It never throws and never blocks the screen.
 */
export function createPatternLookup(options: PatternLookupOptions): PatternLookup {
  const concurrency = options.concurrency ?? 4;
  const maxRetries = options.maxRateLimitRetries ?? 3;
  const delayFor = options.retryDelayMs ?? ((attempt) => Math.min(2000 * 2 ** attempt, 15_000));
  const entries = new Map<string, LookupEntry>();
  const attempts = new Map<string, number>();
  const queue: string[] = [];
  let active = 0;

  const changed = () => options.onChange?.();

  function enqueue(id: string): void {
    if (!queue.includes(id)) queue.push(id);
    entries.set(id, { state: 'loading' });
    pump();
  }

  function pump(): void {
    while (active < concurrency && queue.length > 0) {
      const id = queue.shift();
      if (id === undefined) break;
      active += 1;
      void run(id).finally(() => {
        active -= 1;
        pump();
      });
    }
  }

  async function run(id: string): Promise<void> {
    const tries = (attempts.get(id) ?? 0) + 1;
    attempts.set(id, tries);
    try {
      const pattern = await options.fetchPattern(id);
      entries.set(id, { state: 'ready', pattern });
    } catch (error) {
      if (isApiClientError(error) && error.code === 'not_found') {
        entries.set(id, { state: 'unavailable' });
      } else {
        const rateLimited = isApiClientError(error) && error.code === 'rate_limited';
        entries.set(id, { state: 'failed', attempts: tries, rateLimited });
        if (rateLimited && tries <= maxRetries) {
          setTimeout(() => {
            if (entries.get(id)?.state === 'failed') enqueue(id);
          }, delayFor(tries));
        }
      }
    }
    changed();
  }

  return {
    request(ids) {
      let added = false;
      for (const id of ids) {
        if (entries.has(id)) continue; // loaded, loading, unavailable or failed (retry is manual)
        enqueue(id);
        added = true;
      }
      if (added) changed();
    },
    get: (id) => entries.get(id),
    seed(pattern) {
      if (entries.get(pattern.id)?.state === 'ready') return;
      entries.set(pattern.id, { state: 'ready', pattern });
      changed();
    },
    retry(id) {
      const current = entries.get(id);
      if (current?.state !== 'failed') return;
      attempts.set(id, 0);
      enqueue(id);
      changed();
    },
    get active() {
      return active;
    },
  };
}
