import { z } from 'zod';
import { IsoDateTimeSchema, type AuthTokens } from '@amigurumi/contracts';
import { pairFromRefreshToken, type HydrateOutcome, type TokenStore } from './tokens.ts';

/**
 * Storage for small secrets that survives an app restart. The mobile app passes its `SecureSession` (Android
 * Keystore-backed); tests pass an in-memory fake. Structural, so this package does not depend on the app.
 */
export interface SecretStorage {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
}

export type PersistOperation = 'read' | 'write' | 'remove';

export interface PersistentTokenStoreOptions {
  /** Entry name inside the secret storage. */
  key?: string;
  now?: () => number;
  /**
   * Called when storage failed (after one retry). Receives the operation only: never a token, never an error message.
   * The reader stays signed in for this run; the stored copy may be stale.
   */
  onPersistError?: (operation: PersistOperation) => void;
}

export interface PersistentTokenStore extends TokenStore {
  userId(): string | null;
  hydrate(): Promise<HydrateOutcome>;
  flush(): Promise<void>;
  forget(): Promise<void>;
}

/** What is stored: the refresh token and what is needed to use it. Never the access token. */
const StoredSessionSchema = z.strictObject({
  v: z.literal(1),
  refreshToken: z.string().min(1).max(4096),
  refreshTokenExpiresAt: IsoDateTimeSchema,
  userId: z.string().min(1).max(128),
});
export type StoredSession = z.infer<typeof StoredSessionSchema>;

export const STORED_SESSION_VERSION = 1;
export const DEFAULT_SESSION_KEY = 'session';

const noop = (): void => undefined;
/** Nothing is stored for this reader. */
const ABSENT = Symbol('absent');
/** What the storage holds is not known (before the first read or write). */
const UNKNOWN = Symbol('unknown');

/** The text stored for a pair: versioned JSON with the refresh token, its expiry and the owner. */
export function serializeSession(tokens: AuthTokens, userId: string): string {
  const payload: StoredSession = {
    v: STORED_SESSION_VERSION,
    refreshToken: tokens.refreshToken,
    refreshTokenExpiresAt: tokens.refreshTokenExpiresAt,
    userId,
  };
  return JSON.stringify(payload);
}

/** Parses stored text. Anything malformed, of another version or already expired is `null`. */
export function parseStoredSession(raw: string, now: number): StoredSession | null {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return null;
  }
  const parsed = StoredSessionSchema.safeParse(json);
  if (!parsed.success) return null;
  const expiresAt = Date.parse(parsed.data.refreshTokenExpiresAt);
  return Number.isFinite(expiresAt) && expiresAt > now ? parsed.data : null;
}

/**
 * A token store that keeps the refresh token in secret storage and everything else in memory.
 *
 * - `hydrate()` reads once at start-up. A stored refresh token becomes a pair WITHOUT an access token: the API client
 *   refreshes before its first request. Corrupt, wrong-version or expired data is removed.
 * - `set()` writes through: memory changes at once, the stored copy follows through ONE promise chain, so writes reach
 *   storage in the order they were issued and the last `set` wins, however long each write takes. A refresh that
 *   changes only the access token writes nothing.
 * - `flush()` resolves when everything issued so far is durable. The client awaits it right after a rotation and before
 *   it uses the new pair (the server treats a reused refresh token as theft, so the new one must not exist only in memory
 *   while the old one is still the stored copy).
 * - `forget()` removes the stored copy and stops persisting until the next sign-in (logout, account deletion).
 * - Storage failures never throw into the app: the reader stays signed in for this run and `onPersistError` hears about it.
 */
export function createPersistentTokenStore(
  storage: SecretStorage,
  options: PersistentTokenStoreOptions = {},
): PersistentTokenStore {
  const key = options.key ?? DEFAULT_SESSION_KEY;
  const now = options.now ?? Date.now;
  const listeners = new Set<(tokens: AuthTokens | null) => void>();

  let current: AuthTokens | null = null;
  let owner: string | null = null;
  /** After `forget()`: memory only until the next sign-in. */
  let blocked = false;
  /** Counts every change, so a slow `hydrate()` never overwrites a sign-in that happened meanwhile. */
  let version = 0;
  let queued: string | typeof ABSENT | typeof UNKNOWN = UNKNOWN;
  let chain: Promise<void> = Promise.resolve();
  let hydration: Promise<HydrateOutcome> | null = null;

  function report(operation: PersistOperation): void {
    try {
      options.onPersistError?.(operation);
    } catch {
      // a faulty observer must never break the session
    }
  }

  function enqueue<T>(job: () => Promise<T>): Promise<T> {
    const run = chain.then(job);
    chain = run.then(noop, noop);
    return run;
  }

  async function attempt(
    operation: PersistOperation,
    action: () => Promise<void>,
  ): Promise<boolean> {
    for (let tries = 0; tries < 2; tries += 1) {
      try {
        await action();
        return true;
      } catch {
        // retry once, then give up quietly (never log: the error text could carry details of the entry)
      }
    }
    report(operation);
    return false;
  }

  async function write(text: string): Promise<void> {
    const ok = await attempt('write', () => storage.set(key, text));
    if (!ok && queued === text) queued = UNKNOWN;
  }

  async function remove(): Promise<void> {
    const ok = await attempt('remove', () => storage.remove(key));
    if (!ok && queued === ABSENT) queued = UNKNOWN;
  }

  /** Brings the stored copy in line with memory (no-op when it already is, or when persisting is blocked). */
  function schedule(): void {
    if (blocked) return;
    let desired: string | typeof ABSENT;
    if (current === null) desired = ABSENT;
    else if (owner === null)
      return; // nobody owns this pair: it cannot be stored, memory only
    else desired = serializeSession(current, owner);
    if (desired === queued) return;
    queued = desired;
    void enqueue(() => (desired === ABSENT ? remove() : write(desired)));
  }

  function notify(): void {
    for (const listener of listeners) listener(current);
  }

  async function load(stamp: number): Promise<HydrateOutcome> {
    let raw: string | null;
    try {
      raw = await storage.get(key);
    } catch {
      report('read');
      return 'empty';
    }
    if (version !== stamp) return 'empty'; // a sign-in or sign-out got in first: it wins
    if (raw === null) {
      queued = ABSENT;
      return 'empty';
    }
    const stored = parseStoredSession(raw, now());
    if (!stored) {
      queued = ABSENT;
      await remove();
      return 'discarded';
    }
    current = pairFromRefreshToken(stored.refreshToken, stored.refreshTokenExpiresAt);
    owner = stored.userId;
    queued = raw === serializeSession(current, owner) ? raw : UNKNOWN;
    notify();
    return 'restored';
  }

  return {
    get: () => current,
    userId: () => owner,

    set(tokens, userId) {
      version += 1;
      if (tokens === null) {
        current = null;
        owner = null;
        blocked = false;
      } else {
        if (userId !== undefined) {
          owner = userId;
          blocked = false; // a sign-in starts persisting again
        }
        current = tokens;
      }
      notify();
      schedule();
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    hydrate() {
      const stamp = version;
      hydration ??= enqueue(() => load(stamp));
      return hydration;
    },

    flush() {
      return chain.then(noop);
    },

    forget() {
      version += 1;
      blocked = true;
      queued = ABSENT;
      return enqueue(() => remove()).then(noop);
    },
  };
}
