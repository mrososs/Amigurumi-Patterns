import type { SecureSession } from './secureSession.ts';
import type { SecureSessionPluginApi } from './secureSessionPlugin.ts';

/**
 * Test doubles for the secure session (used by `*.test.ts` only; never imported by the app).
 * Nothing here is a security claim: only a device proves the Keystore works.
 */

export interface FakeSecureSession extends SecureSession {
  /** What is "stored" right now. */
  readonly data: Map<string, string>;
  /** Every operation in the order it FINISHED, as `set:<key>`, `remove:<key>`, `clear`. */
  readonly log: string[];
  /** Milliseconds each write takes (to prove ordering under slow storage). */
  writeDelayMs: number;
  /** Make the next N operations fail with a plain error. */
  failNext: number;
}

/** An in-memory stand-in that behaves like a persistent secure session (`persistent: true`). */
export function createFakeSecureSession(
  initial: Record<string, string> = {},
  options: { persistent?: boolean } = {},
): FakeSecureSession {
  const data = new Map(Object.entries(initial));
  const persistent = options.persistent ?? true;

  function maybeFail(): void {
    if (fake.failNext > 0) {
      fake.failNext -= 1;
      throw new Error('storage failed');
    }
  }

  const fake: FakeSecureSession = {
    data,
    log: [],
    writeDelayMs: 0,
    failNext: 0,
    persistent,
    ready: () => Promise.resolve(persistent),
    get(key) {
      maybeFail();
      return Promise.resolve(data.get(key) ?? null);
    },
    async set(key, value) {
      maybeFail();
      await new Promise((resolve) => setTimeout(resolve, fake.writeDelayMs));
      data.set(key, value);
      fake.log.push(`set:${key}`);
    },
    remove(key) {
      maybeFail();
      data.delete(key);
      fake.log.push(`remove:${key}`);
      return Promise.resolve();
    },
    clear() {
      maybeFail();
      data.clear();
      fake.log.push('clear');
      return Promise.resolve();
    },
  };
  return fake;
}

export interface FakePlugin extends SecureSessionPluginApi {
  readonly data: Map<string, string>;
  readonly calls: string[];
  /** What `isAvailable()` answers (any shape, to test parsing). */
  availability: unknown;
  /** Reject the next call with this error. */
  rejectNext: unknown;
  /** Never answer (a hung native call). */
  hang: boolean;
}

/** A fake of the native plugin's bridge, answering in the shapes the Java class sends. */
export function createFakePlugin(): FakePlugin {
  const data = new Map<string, string>();
  const plugin: FakePlugin = {
    data,
    calls: [],
    availability: { available: true, secureHardware: true, sdkInt: 34 },
    rejectNext: null,
    hang: false,
    async isAvailable() {
      plugin.calls.push('isAvailable');
      return act(plugin.availability);
    },
    async get({ key }) {
      plugin.calls.push(`get:${key}`);
      return act({ value: data.get(key) ?? null });
    },
    async set({ key, value }) {
      plugin.calls.push(`set:${key}`);
      await act(null);
      data.set(key, value);
      return {};
    },
    async remove({ key }) {
      plugin.calls.push(`remove:${key}`);
      await act(null);
      data.delete(key);
      return {};
    },
    async clear() {
      plugin.calls.push('clear');
      await act(null);
      data.clear();
      return {};
    },
  };

  async function act<T>(answer: T): Promise<T> {
    if (plugin.hang) return new Promise<T>(() => undefined);
    if (plugin.rejectNext !== null) {
      const error = plugin.rejectNext;
      plugin.rejectNext = null;
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- the Capacitor bridge rejects with plain `{ code, message }` objects
      throw error;
    }
    return Promise.resolve(answer);
  }
  return plugin;
}
