export interface ProgressSnapshot {
  scrollRatio: number;
  blockId: string | null;
}

export interface ProgressSaver {
  /** Note that the position changed; saves after `delayMs` of quiet. */
  schedule(): void;
  /** Save right now if something changed since the last save (leaving the page, app to background). */
  flush(): void;
  /** Drop any pending save (e.g. when the reader is not signed in). */
  cancel(): void;
  /** Record a position that is already stored on the server, so it is not saved again unchanged. */
  seed(snapshot: ProgressSnapshot): void;
  readonly pending: boolean;
}

export interface ProgressSaverOptions {
  delayMs?: number;
  /** Current position, read at save time. Return `null` to skip (e.g. before the position was restored). */
  snapshot: () => ProgressSnapshot | null;
  save: (snapshot: ProgressSnapshot) => void;
}

/**
 * Debounced reading-position saver. A flush sends only when the position differs from the last saved one, so
 * leaving a page you did not scroll does not write anything.
 */
export function createProgressSaver(options: ProgressSaverOptions): ProgressSaver {
  const delay = options.delayMs ?? 1500;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let last: ProgressSnapshot | null = null;

  function clear(): void {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  }

  function send(): void {
    clear();
    const snap = options.snapshot();
    if (!snap) return;
    if (
      last &&
      last.blockId === snap.blockId &&
      Math.abs(last.scrollRatio - snap.scrollRatio) < 0.005
    ) {
      return;
    }
    last = snap;
    options.save(snap);
  }

  return {
    schedule() {
      clear();
      timer = setTimeout(send, delay);
    },
    flush: send,
    cancel: clear,
    seed(snapshot) {
      last = snapshot;
    },
    get pending() {
      return timer !== null;
    },
  };
}
