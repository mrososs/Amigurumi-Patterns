import { ref, watch } from 'vue';
import { useNative } from '../../../native/index.ts';
import { useSessionStore } from '../../../stores/session.ts';
import { createWriteQueue } from '../lib/writeQueue.ts';

/** Number of writes (notes, highlights, reading position) that have not reached the server yet. */
const pending = ref(0);
const queue = createWriteQueue({
  onChange: (count) => {
    pending.value = count;
  },
});
let wired = false;

/**
 * The one in-memory queue of failed writes, shared by the reader and the notes screens. It retries automatically
 * (back-off timer, device back online, app back in the foreground) and by hand (`retryNow`). It is emptied when the account
 * changes so a waiting note can never be sent under another account. Nothing is persisted to browser storage.
 */
export function useWriteQueue() {
  if (!wired) {
    wired = true;
    const session = useSessionStore();
    watch(
      () => session.user?.id ?? null,
      () => {
        queue.clear();
      },
    );
    queue.attach({
      onOnline(listener) {
        window.addEventListener('online', listener);
        const stopResume = useNative().lifecycle.onResume(listener);
        return () => {
          window.removeEventListener('online', listener);
          stopResume();
        };
      },
    });
  }
  return { queue, pending, retryNow: () => queue.flush() };
}

/** Test hook: forget the queue and let the next `useWriteQueue()` wire itself again. */
export function resetWriteQueueForTests(): void {
  queue.clear();
  wired = false;
}
