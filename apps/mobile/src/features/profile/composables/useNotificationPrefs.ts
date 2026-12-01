import { computed, ref, watch } from 'vue';
import { useApiMutation, useApiQuery, type CallOutput } from '@amigurumi/api-client';
import { useLocale } from '../../../shared/components/useLocale.ts';
import { useToast } from '../../../shared/components/useToast.ts';
import { useSessionStore } from '../../../stores/session.ts';

export type NotificationPreferences = CallOutput<'getNotificationPreferences'>;
export type PreferenceKey = keyof NotificationPreferences;

/**
 * The three notification switches. The UI updates immediately; if the API refuses, the switch goes back to the
 * server's value and a toast explains. Only signed-in readers have preferences.
 */
export function useNotificationPrefs() {
  const session = useSessionStore();
  const toast = useToast();
  const { t } = useLocale();

  const query = useApiQuery('getNotificationPreferences', undefined, {
    enabled: computed(() => session.isSignedIn),
  });
  const mutation = useApiMutation('updateNotificationPreferences');

  const prefs = ref<NotificationPreferences | null>(null);
  watch(
    () => query.data.value,
    (data) => {
      if (data) prefs.value = { ...data };
    },
    { immediate: true },
  );

  async function set(key: PreferenceKey, value: boolean): Promise<void> {
    const previous = prefs.value;
    if (!previous) return;
    const next = { ...previous, [key]: value };
    prefs.value = next;
    try {
      const saved = await mutation.mutateAsync({ body: next });
      prefs.value = { ...saved };
    } catch {
      prefs.value = previous;
      toast(t('profile.settings.saveFailed'), 'error');
    }
  }

  return { prefs, query, set };
}
