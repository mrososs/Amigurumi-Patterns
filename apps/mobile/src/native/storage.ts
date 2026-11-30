/**
 * Non-sensitive key/value persistence (language, onboarding flag, reading appearance).
 *
 * NEVER store tokens, notes, highlights or any personal content here: this web implementation is localStorage.
 * Secrets belong in the secure-session abstraction (`native/secureSession.ts`), notes in the API.
 * Capacitor Preferences can replace the web implementation later without touching callers.
 */
export interface KeyValueStorage {
  get(key: string): string | null;
  set(key: string, value: string): void;
  remove(key: string): void;
}

export function createWebStorage(namespace = 'amg'): KeyValueStorage {
  const k = (key: string) => `${namespace}:${key}`;
  return {
    get(key) {
      try {
        return localStorage.getItem(k(key));
      } catch {
        return null;
      }
    },
    set(key, value) {
      try {
        localStorage.setItem(k(key), value);
      } catch {
        // storage unavailable (private mode, quota): the app keeps working without persistence
      }
    },
    remove(key) {
      try {
        localStorage.removeItem(k(key));
      } catch {
        // ignore
      }
    },
  };
}

export function createMemoryStorage(): KeyValueStorage {
  const map = new Map<string, string>();
  return {
    get: (key) => map.get(key) ?? null,
    set: (key, value) => void map.set(key, value),
    remove: (key) => void map.delete(key),
  };
}
