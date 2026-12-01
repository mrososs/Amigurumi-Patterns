import { isRetryableWrite } from './writeErrors.ts';

export interface WriteQueueOptions {
  /** Called whenever the number of waiting writes changes. */
  onChange?: (pending: number) => void;
  /** A write was refused for good (403, 404, 409, validation); it has been dropped. */
  onDropped?: (key: string, error: unknown) => void;
  /** Delay before the first automatic retry; doubles up to `maxDelayMs`. */
  baseDelayMs?: number;
  maxDelayMs?: number;
}

export interface WriteQueue {
  /**
   * Remember a write that could not be delivered. A newer write with the same `key` replaces the older one
   * (the latest intent wins, e.g. the latest scroll position or the latest text of a note).
   */
  enqueue(key: string, run: () => Promise<void>): void;
  /** Try every waiting write now, in order. Resolves with how many are still waiting. */
  flush(): Promise<number>;
  readonly size: number;
  has(key: string): boolean;
  /** Forget everything (sign-out). Waiting writes belong to the previous account and must never be sent. */
  clear(): void;
  /** Retry when the device is back online and when the app returns to the foreground. Returns the detach function. */
  attach(target: { onOnline(listener: () => void): () => void }): () => void;
}

/**
 * IN-MEMORY queue for failed writes (annotations, reading position). By design it never touches localStorage or
 * IndexedDB: note text is private and must not be persisted in the browser, so a write that is still waiting when the page
 * is closed is lost, and the UI says so while it is waiting ("not saved yet, retry").
 */
export function createWriteQueue(options: WriteQueueOptions = {}): WriteQueue {
  const base = options.baseDelayMs ?? 5_000;
  const max = options.maxDelayMs ?? 60_000;
  const waiting = new Map<string, () => Promise<void>>();
  let timer: ReturnType<typeof setTimeout> | null = null;
  let delay = base;
  let flushing: Promise<number> | null = null;
  let generation = 0;

  const notify = () => options.onChange?.(waiting.size);

  function schedule(): void {
    if (timer !== null || waiting.size === 0) return;
    timer = setTimeout(() => {
      timer = null;
      void flush();
    }, delay);
    delay = Math.min(delay * 2, max);
  }

  function flush(): Promise<number> {
    if (flushing) return flushing;
    const myGeneration = generation;
    flushing = (async () => {
      if (timer !== null) clearTimeout(timer);
      timer = null;
      for (const [key, run] of [...waiting]) {
        if (myGeneration !== generation) break;
        // a newer write may have replaced this one while we were awaiting another
        if (waiting.get(key) !== run) continue;
        try {
          await run();
          if (waiting.get(key) === run) waiting.delete(key);
          delay = base;
        } catch (error) {
          if (isRetryableWrite(error)) break; // still offline or overloaded: keep the order, try again later
          if (waiting.get(key) === run) waiting.delete(key);
          options.onDropped?.(key, error);
        }
      }
      notify();
      schedule();
      return waiting.size;
    })().finally(() => {
      flushing = null;
    });
    return flushing;
  }

  return {
    enqueue(key, run) {
      waiting.set(key, run);
      notify();
      schedule();
    },
    flush,
    get size() {
      return waiting.size;
    },
    has: (key) => waiting.has(key),
    clear() {
      generation += 1;
      waiting.clear();
      if (timer !== null) clearTimeout(timer);
      timer = null;
      delay = base;
      notify();
    },
    attach(target) {
      return target.onOnline(() => {
        void flush();
      });
    },
  };
}
