import { ref } from 'vue';

/**
 * Lets only one run of an async action happen at a time (form submit, upload, delete). A second call while the first
 * is still running is ignored, even when it arrives in the same tick, before any reactive "pending" flag updates.
 */
export function useSubmitGuard() {
  const running = ref(false);

  async function run<T>(action: () => Promise<T>): Promise<T | undefined> {
    if (running.value) return undefined;
    running.value = true;
    try {
      return await action();
    } finally {
      running.value = false;
    }
  }

  return { running, run };
}
