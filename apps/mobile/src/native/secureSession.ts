import { Capacitor } from '@capacitor/core';
import {
  SECURE_SESSION_PLUGIN_NAME,
  SecureSessionError,
  SecureSessionNative,
  parseAvailability,
  parseGetResult,
  secureSessionErrorCode,
  type SecureSessionPluginApi,
} from './secureSessionPlugin.ts';

export { SecureSessionError } from './secureSessionPlugin.ts';
export type { SecureSessionErrorCode, SecureSessionPluginApi } from './secureSessionPlugin.ts';

/**
 * Secure session storage for the refresh token (and nothing else).
 *
 * REAL on Android (written, NOT verified on a device): the `SecureSession` plugin encrypts every value with an AES-256-GCM
 * key held in the Android Keystore (`apps/mobile/native/android/SecureSessionPlugin.java`, design and limits in
 * `docs/development/NATIVE-SECURE-SESSION.md`). On the web there is no secure storage: tokens must never go to
 * `localStorage`, `sessionStorage`, IndexedDB or Capacitor Preferences (all plain text; AGENTS.md), so the fallback keeps
 * them in memory and says so with `persistent: false` (a reload signs the reader out, by design).
 *
 * Never pretend: when the plugin is missing, or its Keystore probe fails on this device, the session falls back to memory
 * and `persistent` stays `false`. The rest of the app reads that flag; it is never assumed.
 */
export interface SecureSession {
  /**
   * True only after the Android Keystore answered a real encrypt/decrypt probe: values then survive an app restart.
   * False on the web, when the plugin is missing, when the probe failed, and before the first call (use `ready()`).
   */
  readonly persistent: boolean;
  /** Settles once the backend is decided (the native probe has run). Resolves to `persistent`. Never rejects. */
  ready(): Promise<boolean>;
  /** The value, or `null` when absent (an unreadable stored value is deleted and reported as absent). */
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
  clear(): Promise<void>;
}

export function createMemorySecureSession(): SecureSession {
  const map = new Map<string, string>();
  return {
    persistent: false,
    ready: () => Promise.resolve(false),
    get: (key) => Promise.resolve(map.get(key) ?? null),
    set: (key, value) => {
      map.set(key, value);
      return Promise.resolve();
    },
    remove: (key) => {
      map.delete(key);
      return Promise.resolve();
    },
    clear: () => {
      map.clear();
      return Promise.resolve();
    },
  };
}

/** Entry names the plugin accepts (it validates the same rule). */
const ENTRY_NAME = /^[A-Za-z0-9._-]{1,64}$/u;
/** Values are tiny (a token and a date). Matches the plugin's limit. */
const MAX_VALUE_CHARS = 16 * 1024;
const DEFAULT_TIMEOUT_MS = 8000;

export interface NativeSecureSessionOptions {
  /** A native call that takes longer is reported as `TIMEOUT` (default 8 s). */
  timeoutMs?: number;
}

/** Runs one bridge call: bounded in time, and any failure becomes a `SecureSessionError` with a code only. */
async function bridge<T>(call: () => Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new SecureSessionError('TIMEOUT'));
    }, timeoutMs);
  });
  try {
    return await Promise.race([call(), timeout]);
  } catch (error) {
    throw error instanceof SecureSessionError
      ? error
      : new SecureSessionError(secureSessionErrorCode(error));
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

/**
 * The Keystore-backed session over the native plugin. The first call runs `isAvailable()`; when it is not a clean yes the
 * session is a memory session (`persistent: false`) for the rest of the run.
 */
export function createNativeSecureSession(
  plugin: SecureSessionPluginApi,
  options: NativeSecureSessionOptions = {},
): SecureSession {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const fallback = createMemorySecureSession();
  let native = false;
  let decision: Promise<boolean> | null = null;

  function decide(): Promise<boolean> {
    decision ??= bridge(() => plugin.isAvailable(), timeoutMs).then(
      (raw) => {
        native = parseAvailability(raw).available;
        return native;
      },
      () => {
        native = false;
        return false;
      },
    );
    return decision;
  }

  function checkKey(key: string): void {
    if (!ENTRY_NAME.test(key)) throw new SecureSessionError('INVALID_ARGUMENT');
  }

  return {
    get persistent() {
      return native;
    },
    ready: decide,

    async get(key) {
      checkKey(key);
      if (!(await decide())) return fallback.get(key);
      return parseGetResult(await bridge(() => plugin.get({ key }), timeoutMs));
    },

    async set(key, value) {
      checkKey(key);
      if (value.length > MAX_VALUE_CHARS) throw new SecureSessionError('INVALID_ARGUMENT');
      if (!(await decide())) return fallback.set(key, value);
      await bridge(() => plugin.set({ key, value }), timeoutMs);
    },

    async remove(key) {
      checkKey(key);
      if (!(await decide())) return fallback.remove(key);
      await bridge(() => plugin.remove({ key }), timeoutMs);
    },

    async clear() {
      if (!(await decide())) return fallback.clear();
      await bridge(() => plugin.clear(), timeoutMs);
    },
  };
}

export interface SecureSessionOptions extends NativeSecureSessionOptions {
  /** Defaults to `Capacitor.isNativePlatform()`. */
  native?: boolean;
  /** Defaults to the registered `SecureSession` plugin when the native layer has it. */
  plugin?: SecureSessionPluginApi;
}

/**
 * What the app uses: the Keystore-backed session inside the Android app, the honest in-memory one everywhere else
 * (browser, tests, and an Android build that does not contain the plugin).
 */
export function createSecureSession(options: SecureSessionOptions = {}): SecureSession {
  const native = options.native ?? Capacitor.isNativePlatform();
  if (!native) return createMemorySecureSession();
  const plugin =
    options.plugin ??
    (Capacitor.isPluginAvailable(SECURE_SESSION_PLUGIN_NAME) ? SecureSessionNative : null);
  if (!plugin) return createMemorySecureSession();
  return createNativeSecureSession(plugin, options);
}
