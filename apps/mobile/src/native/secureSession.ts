/**
 * Secure session storage for the refresh token.
 *
 * REAL IMPLEMENTATION (later task, tested on a device): Android Keystore-backed storage (for example a Capacitor
 * secure-storage plugin using EncryptedSharedPreferences). Tokens must never go to `localStorage` or IndexedDB
 * (AGENTS.md), which is why the web fallback keeps them in memory only: a page reload signs the reader out, by design.
 */
export interface SecureSession {
  /** True when values survive an app restart in hardware-backed storage. */
  readonly persistent: boolean;
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
  clear(): Promise<void>;
}

export function createMemorySecureSession(): SecureSession {
  const map = new Map<string, string>();
  return {
    persistent: false,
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
