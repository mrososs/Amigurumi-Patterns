import { computed } from 'vue';
import { useRouter } from 'vue-router';
import { useApiMutation, useApiQuery, useInvalidate } from '@amigurumi/api-client';
import type { Notification } from '@amigurumi/contracts';
import { useLocale } from '../../../shared/components/useLocale.ts';
import { useToast } from '../../../shared/components/useToast.ts';
import { useSessionStore } from '../../../stores/session.ts';

export interface NotificationGroups {
  today: Notification[];
  earlier: Notification[];
}

function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

/** Splits notifications (newest first) into "today" and "earlier" relative to `now`. */
export function groupNotifications(
  items: readonly Notification[],
  now: Date = new Date(),
): NotificationGroups {
  const sorted = [...items].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );
  return {
    today: sorted.filter((item) => isSameDay(new Date(item.createdAt), now)),
    earlier: sorted.filter((item) => !isSameDay(new Date(item.createdAt), now)),
  };
}

/** The notifications inbox: list, grouping, mark one read (and open its pattern) and mark all read. */
export function useNotifications() {
  const { t } = useLocale();
  const router = useRouter();
  const toast = useToast();
  const invalidate = useInvalidate();
  const session = useSessionStore();

  const query = useApiQuery(
    'listNotifications',
    { query: { page: 1, pageSize: 50 } },
    { enabled: computed(() => session.isSignedIn) },
  );
  const afterChange = () => invalidate('listNotifications', 'getUnreadCount');
  const markOne = useApiMutation('markNotificationRead', { onSuccess: afterChange });
  const markAll = useApiMutation('markAllNotificationsRead', { onSuccess: afterChange });

  const items = computed(() => query.data.value?.items ?? []);
  const groups = computed(() => groupNotifications(items.value));
  const unreadCount = computed(() => items.value.filter((item) => item.readAt === null).length);

  async function open(notification: Notification): Promise<void> {
    try {
      if (notification.readAt === null) {
        await markOne.mutateAsync({ params: { id: notification.id } });
      }
    } catch {
      toast(t('profile.notifications.markFailed'), 'error');
    }
    if (notification.patternId) await router.push(`/pattern/${notification.patternId}`);
  }

  async function readAll(): Promise<void> {
    try {
      await markAll.mutateAsync({});
    } catch {
      toast(t('profile.notifications.markFailed'), 'error');
    }
  }

  return { query, items, groups, unreadCount, open, readAll, readingAll: markAll.isPending };
}
