import { computed, shallowRef, type ComputedRef } from 'vue';
import { Capacitor } from '@capacitor/core';
import {
  ContentProtectionNative,
  parseNativeReport,
  type ContentProtectionPlugin,
  type NativeProtectionReport,
} from './contentProtectionPlugin.ts';

export type { ContentProtectionPlugin, NativeProtectionReport } from './contentProtectionPlugin.ts';

/**
 * Screenshot, screen-recording and recent-apps-preview protection for pattern instructions.
 *
 * REAL on Android: the native plugin sets `FLAG_SECURE` on the activity window (see `contentProtectionPlugin.ts` and
 * `apps/mobile/native/android/`). NOT on the web: a browser has no API to stop an operating-system screenshot, and no
 * CSS, JavaScript or key handler can. On the web this service says so (`web-unsupported`) and never reports protection.
 * Status is determined only from what the native side reads back from the window, never from what was requested.
 *
 * Scopes: every screen or overlay that shows protected content calls `acquire(owner)` and calls the returned function
 * when it stops showing it. Protection is on while ANY scope is held:
 * - the native flag is set only on the 0 -> 1 transition and cleared only on 1 -> 0, so opening a sheet inside a
 *   protected page never touches it;
 * - clearing is debounced (`disableDelayMs`) so moving between two protected routes never drops it in between;
 * - the same owner acquiring twice is one reference; a release is idempotent; the count never goes negative.
 *
 * FAIL CLOSED: if the native call fails, times out, or `getState` does not confirm the flag, the status becomes
 * `native-failed` and the UI must withhold protected content. The flag is re-verified (and re-applied if lost) when the
 * app returns to the foreground (`visibilitychange`, `focus`, `pageshow`).
 */
export type ProtectionStatus =
  /** Native only: the window flag is set and was confirmed by reading it back. Protected content may be shown. */
  | 'native-enforced'
  /** Native only: the flag could not be set or confirmed. Protected content must NOT be shown. */
  | 'native-failed'
  /** Browser: protection is impossible. Content is shown with an honest notice. */
  | 'web-unsupported'
  /** Nothing protected is open (or the first native confirmation is still pending). */
  | 'idle';

export interface ContentProtectionSnapshot {
  status: ProtectionStatus;
  /** Number of distinct owners currently holding a scope. */
  count: number;
  owners: readonly string[];
  /** The last report read back from the native window, or null (web, or not asked yet). */
  native: NativeProtectionReport | null;
  /** Why the last native operation failed, or null. */
  error: string | null;
  /** True while a scope is held and the native confirmation has not arrived yet. */
  pending: boolean;
}

/** Call it to release. Idempotent. `ready` settles when native work queued so far is done (read `status` after). */
export type ProtectionLease = (() => void) & { readonly ready: Promise<ContentProtectionSnapshot> };

export interface ContentProtection {
  readonly platform: string;
  /** Reactive. */
  readonly state: ComputedRef<ContentProtectionSnapshot>;
  /** Hold a named scope. The same owner twice is one reference. */
  acquire(owner: string): ProtectionLease;
  /** Resolves when all queued native work has finished. */
  settled(): Promise<ContentProtectionSnapshot>;
  /** Re-read the window flag and re-apply it if it was lost (also run on resume/focus/pageshow). */
  verify(): Promise<ContentProtectionSnapshot>;
  /** Try again after `native-failed`. */
  retry(): Promise<ContentProtectionSnapshot>;
  dispose(): void;
}

export interface ContentProtectionOptions {
  /** Defaults to `Capacitor.isNativePlatform()`. */
  native?: boolean;
  plugin?: ContentProtectionPlugin;
  platform?: string;
  /** Wait before clearing the flag after the last release (default 60 ms). */
  disableDelayMs?: number;
  /** A native call that takes longer counts as a failure (default 4000 ms). */
  timeoutMs?: number;
  doc?: Document;
  win?: Window;
}

/** Protected content may be rendered only in these states. `idle` with a scope held means "still confirming". */
export function mayShowProtected(status: ProtectionStatus): boolean {
  return status === 'native-enforced' || status === 'web-unsupported';
}

function reason(error: unknown): string {
  return error instanceof Error && error.message ? error.message : 'native-call-failed';
}

export function createContentProtection(options: ContentProtectionOptions = {}): ContentProtection {
  const native = options.native ?? Capacitor.isNativePlatform();
  const plugin = options.plugin ?? ContentProtectionNative;
  const platform = options.platform ?? Capacitor.getPlatform();
  const disableDelayMs = options.disableDelayMs ?? 60;
  const timeoutMs = options.timeoutMs ?? 4000;

  const owners = new Map<string, number>();
  /** The last read-back said the flag is set. */
  let confirmed = false;
  /** The flag may be set (an enable was attempted and the window has not been read back as clear since). */
  let maybeOn = false;
  let failed: string | null = null;
  let releaseError: string | null = null;
  let report: NativeProtectionReport | null = null;
  let disableDue = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let chain: Promise<void> = Promise.resolve();
  let disposed = false;

  const snapshot = shallowRef<ContentProtectionSnapshot>({
    status: 'idle',
    count: 0,
    owners: [],
    native: null,
    error: null,
    pending: false,
  });

  function publish(): void {
    const count = owners.size;
    let status: ProtectionStatus;
    if (!native) status = count > 0 ? 'web-unsupported' : 'idle';
    else if (count === 0) status = 'idle';
    else if (failed !== null) status = 'native-failed';
    else status = confirmed ? 'native-enforced' : 'idle';
    snapshot.value = {
      status,
      count,
      owners: [...owners.keys()],
      native: report,
      error: failed ?? releaseError,
      pending: native && count > 0 && !confirmed && failed === null,
    };
  }

  function withTimeout<T>(call: Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const guard = setTimeout(() => {
        reject(new Error('native-timeout'));
      }, timeoutMs);
      call.then(
        (value) => {
          clearTimeout(guard);
          resolve(value);
        },
        (error: unknown) => {
          clearTimeout(guard);
          reject(error instanceof Error ? error : new Error(reason(error)));
        },
      );
    });
  }

  async function readState(): Promise<NativeProtectionReport> {
    const parsed = parseNativeReport(await withTimeout(plugin.getState()));
    if (!parsed) throw new Error('invalid-native-report');
    return parsed;
  }

  async function enableNative(): Promise<void> {
    maybeOn = true;
    try {
      await withTimeout(plugin.enable());
      const read = await readState();
      report = read;
      if (read.secure) {
        confirmed = true;
        failed = null;
        releaseError = null;
      } else {
        confirmed = false;
        failed = 'flag-not-set';
      }
    } catch (error) {
      confirmed = false;
      failed = reason(error);
    }
    publish();
  }

  async function disableNative(): Promise<void> {
    try {
      await withTimeout(plugin.disable());
      const read = await readState();
      report = read;
      if (read.secure) {
        releaseError = 'release-not-confirmed';
      } else {
        maybeOn = false;
        confirmed = false;
        failed = null;
        releaseError = null;
      }
    } catch (error) {
      releaseError = reason(error);
    }
    publish();
  }

  async function pass(): Promise<void> {
    if (disposed || !native) return;
    if (owners.size > 0) {
      if (!confirmed) await enableNative();
      return;
    }
    if (disableDue) {
      disableDue = false;
      if (maybeOn) await disableNative();
    }
  }

  function enqueue(task: () => Promise<void>): Promise<void> {
    chain = chain.then(task).catch(() => undefined);
    return chain;
  }

  function settled(): Promise<ContentProtectionSnapshot> {
    return chain.then(() => snapshot.value);
  }

  function clearTimer(): void {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  }

  function scheduleDisable(): void {
    if (!native) return;
    clearTimer();
    timer = setTimeout(() => {
      timer = null;
      if (owners.size > 0) return;
      disableDue = true;
      void enqueue(pass);
    }, disableDelayMs);
  }

  function acquire(owner: string): ProtectionLease {
    clearTimer();
    owners.set(owner, (owners.get(owner) ?? 0) + 1);
    publish();
    if (native && !disposed) void enqueue(pass);
    let released = false;
    const release = (): void => {
      if (released) return;
      released = true;
      const left = (owners.get(owner) ?? 0) - 1;
      if (left > 0) owners.set(owner, left);
      else owners.delete(owner);
      publish();
      if (owners.size === 0) scheduleDisable();
    };
    return Object.assign(release, { ready: settled() });
  }

  function verify(): Promise<ContentProtectionSnapshot> {
    if (!native) return Promise.resolve(snapshot.value);
    return enqueue(async () => {
      if (disposed) return;
      try {
        const read = await readState();
        report = read;
        if (owners.size > 0) {
          if (read.secure) {
            maybeOn = true;
            confirmed = true;
            failed = null;
            releaseError = null;
            publish();
          } else {
            // Lost (for example the window was recreated): set it again and read it back.
            confirmed = false;
            await enableNative();
          }
          return;
        }
        if (read.secure && timer === null) {
          // Still on although nothing protected is open: clear it (never leave it stuck on).
          maybeOn = true;
          disableDue = true;
          await pass();
        } else if (!read.secure) {
          maybeOn = false;
          confirmed = false;
          releaseError = null;
        }
      } catch (error) {
        if (owners.size > 0) {
          confirmed = false;
          failed = reason(error);
        }
      }
      publish();
    }).then(() => snapshot.value);
  }

  function retry(): Promise<ContentProtectionSnapshot> {
    if (!native) return Promise.resolve(snapshot.value);
    return enqueue(async () => {
      if (disposed || owners.size === 0) return;
      confirmed = false;
      await enableNative();
    }).then(() => snapshot.value);
  }

  // Re-assert whenever the app comes back. The plugin also re-applies the flag natively on start/resume.
  const doc = options.doc ?? (typeof document === 'undefined' ? undefined : document);
  const win = options.win ?? (typeof window === 'undefined' ? undefined : window);
  const onVisibility = (): void => {
    if (doc?.visibilityState === 'visible') void verify();
  };
  const onWake = (): void => {
    void verify();
  };
  if (native) {
    doc?.addEventListener('visibilitychange', onVisibility);
    win?.addEventListener('focus', onWake);
    win?.addEventListener('pageshow', onWake);
  }

  function dispose(): void {
    disposed = true;
    clearTimer();
    doc?.removeEventListener('visibilitychange', onVisibility);
    win?.removeEventListener('focus', onWake);
    win?.removeEventListener('pageshow', onWake);
  }

  return {
    platform,
    state: computed(() => snapshot.value),
    acquire,
    settled,
    verify,
    retry,
    dispose,
  };
}
