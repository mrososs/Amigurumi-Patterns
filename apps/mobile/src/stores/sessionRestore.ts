import { ref, shallowRef } from 'vue';
import { defineStore } from 'pinia';

/**
 * - `ready`: nothing to wait for (no stored session, or the restore finished: signed in or out).
 * - `restoring`: a stored refresh token is being used to sign the reader back in. The app shows its splash, not sign-in.
 * - `failed`: the server could not be reached (network, 5xx, 429). The stored session is KEPT; the reader sees the
 *   error state with Retry and is never signed out for this.
 */
export type RestorePhase = 'ready' | 'restoring' | 'failed';

/**
 * Progress of the start-up session restore. Holds no token and no profile: only the phase and the (translatable) error,
 * so Vue devtools and pinia state never show a secret.
 */
export const useRestoreStore = defineStore('sessionRestore', () => {
  const phase = ref<RestorePhase>('ready');
  const error = shallowRef<unknown>(null);

  function begin(): void {
    phase.value = 'restoring';
    error.value = null;
  }
  function fail(reason: unknown): void {
    phase.value = 'failed';
    error.value = reason;
  }
  function finish(): void {
    phase.value = 'ready';
    error.value = null;
  }

  return { phase, error, begin, fail, finish };
});
