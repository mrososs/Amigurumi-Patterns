import { inject, type App } from 'vue';
import type { ApiClient, TokenStore } from '@amigurumi/api-client';
import type { User } from '@amigurumi/contracts';

/** What the restore needs to publish its progress (the pinia `sessionRestore` store satisfies it). */
export interface RestoreProgress {
  begin(): void;
  fail(error: unknown): void;
  finish(): void;
}

export interface SessionRestore {
  /**
   * Reads secure storage and, if a refresh token is there, starts signing the reader back in. Resolves once storage has been
   * read (the phase is then `restoring` or `ready`); it does NOT wait for the network. Call once, before the first navigation.
   */
  start(): Promise<void>;
  /** Tries again after a failure (the error state's Retry). Resolves when that attempt is over. */
  retry(): Promise<void>;
  /** Resolves when no attempt is running. */
  whenIdle(): Promise<void>;
  /** Resolves when the reader is known to be signed in or out. The first navigation guard waits for it. */
  readonly settled: Promise<void>;
}

export interface SessionRestoreDeps {
  tokens: TokenStore;
  client: Pick<ApiClient, 'call'>;
  session: { setUser(user: User | null): void };
  /** An account holder has obviously passed onboarding (sign-in marks it too). */
  onboarding?: { markOnboardingSeen(): void };
  progress: RestoreProgress;
}

/**
 * Restores the session at start-up from the refresh token kept in secure storage.
 *
 * 1. `tokens.hydrate()`: nothing stored (or the web build) means signed out at once.
 * 2. `getMe`: the API client has a refresh token but no access token, so it refreshes first (single flight, the rotated
 *    refresh token is stored before the request goes out) and then asks for the profile.
 *
 * Outcomes:
 * - success: signed in, profile in the session store.
 * - refresh rejected (401 / 403): the client already cleared the store, storage and notified `onSessionLost` (which opens
 *   sign-in once). Signed out; no error state, no loop.
 * - network, 5xx, 429 (or anything else that leaves the stored token in place): the session is KEPT, the phase becomes
 *   `failed` and the reader chooses Retry. They are never signed out for a flaky connection.
 */
export function createSessionRestore(deps: SessionRestoreDeps): SessionRestore {
  let resolveSettled: () => void = () => undefined;
  const settled = new Promise<void>((resolve) => {
    resolveSettled = resolve;
  });
  let running: Promise<void> | null = null;

  function done(): void {
    deps.progress.finish();
    resolveSettled();
  }

  async function attempt(): Promise<void> {
    deps.progress.begin();
    try {
      const user = await deps.client.call('getMe');
      deps.session.setUser(user);
      deps.onboarding?.markOnboardingSeen();
      done();
    } catch (error) {
      if (deps.tokens.get() === null) {
        done(); // refresh token rejected: signed out, sign-in was already opened by `onSessionLost`
      } else {
        deps.progress.fail(error); // keep the stored session, offer Retry
      }
    }
  }

  function retry(): Promise<void> {
    // One attempt at a time: a double tap on Retry must not start a second refresh.
    running ??= attempt().finally(() => {
      running = null;
    });
    return running;
  }

  async function start(): Promise<void> {
    await deps.tokens.hydrate?.();
    if (deps.tokens.get() === null) {
      done();
      return;
    }
    // Not awaited: verifying the session needs the network and can take seconds. `settled` tells when it is over.
    void retry();
  }

  return { start, retry, settled, whenIdle: () => running ?? Promise.resolve() };
}

const RESTORE_KEY = Symbol('amigurumi-session-restore');

export function provideSessionRestore(app: App, restore: SessionRestore): void {
  app.provide(RESTORE_KEY, restore);
}

/** The restore of this app instance, or `undefined` (unit tests mount pieces without one). */
export function useSessionRestore(): SessionRestore | undefined {
  return inject<SessionRestore | undefined>(RESTORE_KEY, undefined);
}
