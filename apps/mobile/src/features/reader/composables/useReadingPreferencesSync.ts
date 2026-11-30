import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { useApiMutation, useApiQuery } from '@amigurumi/api-client';
import type { ReadingPreferences } from '@amigurumi/contracts';
import type { ReadingSettings } from '@amigurumi/design-tokens';
import { usePreferencesStore } from '../../../stores/preferences.ts';
import { useSessionStore } from '../../../stores/session.ts';

export type PreferencesSyncState = 'local' | 'syncing' | 'synced' | 'failed';

const same = (a: ReadingSettings, b: ReadingSettings): boolean =>
  a.theme === b.theme && a.fontSize === b.fontSize && a.lineSpacing === b.lineSpacing;

/**
 * Keeps the reading appearance (size, line spacing, theme) in sync with the account.
 * - Local first: changes apply instantly through the preferences store (which already persists on the device).
 * - Signed in: the stored account values are merged into the store once (unless the reader already changed
 *   something in this session), and later changes are saved with a debounced `updateReadingPreferences`.
 */
export function useReadingPreferencesSync(options: { delayMs?: number } = {}) {
  const preferences = usePreferencesStore();
  const session = useSessionStore();
  const signedIn = computed(() => session.isSignedIn);
  const delay = options.delayMs ?? 800;

  const remote = useApiQuery('getReadingPreferences', undefined, {
    enabled: () => signedIn.value,
    retry: false,
    staleTime: 0,
  });
  const mutation = useApiMutation('updateReadingPreferences');

  const state = ref<PreferencesSyncState>('local');
  let lastSynced: ReadingSettings | null = null;
  let touchedLocally = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  /** Merge the stored account preferences into the store, once per sign-in. */
  function mergeRemote(data: ReadingPreferences | undefined): void {
    if (!data || lastSynced) return;
    const server: ReadingSettings = {
      theme: data.theme,
      fontSize: data.fontSize,
      lineSpacing: data.lineSpacing,
    };
    lastSynced = server;
    if (touchedLocally) return; // the reader already chose something here; sync it up instead
    preferences.setTheme(server.theme);
    preferences.setFontSize(server.fontSize);
    preferences.setLineSpacing(server.lineSpacing);
    state.value = 'synced';
  }

  // A different account (or a fresh sign-in) starts from its own stored preferences: merge once more for it.
  watch(
    () => session.user?.id ?? null,
    async () => {
      lastSynced = null;
      touchedLocally = false;
      state.value = 'local';
      if (signedIn.value) mergeRemote((await remote.refetch()).data);
    },
  );

  watch(() => remote.data.value, mergeRemote, { immediate: true });

  async function push(): Promise<void> {
    timer = null;
    if (!signedIn.value) return;
    const current = { ...preferences.reading };
    if (lastSynced && same(lastSynced, current)) {
      state.value = 'synced';
      return;
    }
    state.value = 'syncing';
    try {
      await mutation.mutateAsync({ body: current });
      lastSynced = current;
      state.value = 'synced';
    } catch {
      state.value = 'failed';
    }
  }

  watch(
    () => preferences.reading,
    () => {
      // Just merged from the account (or changed back to what is stored): nothing to push.
      if (lastSynced && same(lastSynced, preferences.reading)) return;
      touchedLocally = true;
      if (!signedIn.value) {
        state.value = 'local';
        return;
      }
      state.value = 'syncing';
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(() => void push(), delay);
    },
    { deep: true },
  );

  /** Save right now (the appearance sheet closed or the page is being left). */
  function flush(): void {
    if (timer !== null) {
      clearTimeout(timer);
      void push();
    }
  }

  onBeforeUnmount(flush);

  /** Try the last failed save again (the appearance sheet offers this when sync failed). */
  function retry(): void {
    if (timer !== null) clearTimeout(timer);
    void push();
  }

  return { state, signedIn, flush, retry };
}
