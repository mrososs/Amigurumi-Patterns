import { describe, expect, it, vi } from 'vitest';
import { defineComponent, h } from 'vue';
import type { Transport } from '@amigurumi/api-client';
import type { Notification } from '@amigurumi/contracts';
import {
  errorBody,
  mountWithApp as mountPlain,
  reply,
  settle,
  signInTestUser,
  type MountOptions,
} from '../../../shared/components/testing.ts';
import NotificationsPage from './NotificationsPage.vue';
import { groupNotifications } from '../composables/useNotifications.ts';

vi.mock('@ionic/vue', async (original) =>
  (await import('../../../shared/components/testing.ts')).withIonicMocks(await original()),
);

/** The inbox needs an account: mount, then sign the test reader in. */
async function mountWithApp(component: Parameters<typeof mountPlain>[0], options: MountOptions) {
  const mounted = await mountPlain(component, options);
  signInTestUser(mounted.harness);
  await settle();
  return mounted;
}

const Blank = defineComponent({ render: () => h('div') });
const routes = [{ path: '/:rest(.*)*', component: Blank }];

const PATTERN_ID = '0190a000-0000-7000-8000-0000000000f1';
const NOW = new Date();
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000).toISOString();

function notification(id: number, overrides: Partial<Notification> = {}): Notification {
  return {
    id: `0190a000-0000-7000-8000-00000000000${id}`,
    kind: 'new-pattern',
    title: `Title ${id}`,
    body: `Body ${id}`,
    patternId: null,
    readAt: null,
    createdAt: NOW.toISOString(),
    ...overrides,
  };
}

function inbox(items: Notification[]) {
  const state = { items };
  const transport: Transport = (request) => {
    switch (request.operationId) {
      case 'listNotifications':
        return reply(200, {
          items: state.items,
          page: 1,
          pageSize: 50,
          total: state.items.length,
          hasMore: false,
        });
      case 'markNotificationRead':
        state.items = state.items.map((item) =>
          item.id === request.params.id ? { ...item, readAt: new Date().toISOString() } : item,
        );
        return reply(200, { ok: true });
      case 'markAllNotificationsRead':
        state.items = state.items.map((item) => ({ ...item, readAt: new Date().toISOString() }));
        return reply(200, { ok: true });
      case 'getUnreadCount':
        return reply(200, { count: state.items.filter((item) => item.readAt === null).length });
      default:
        return reply(503, errorBody('unavailable'));
    }
  };
  return transport;
}

describe('NotificationsPage', () => {
  it('groups notifications into today and earlier and marks unread ones', async () => {
    const transport = inbox([
      notification(1),
      notification(2, { createdAt: daysAgo(3), readAt: daysAgo(2) }),
    ]);
    const { wrapper } = await mountWithApp(NotificationsPage, { transport, routes });
    await settle();

    const headings = wrapper.findAll('h2').map((node) => node.text());
    expect(headings).toEqual(['Today', 'Earlier']);
    const items = wrapper.findAll('[data-testid="notification-item"]');
    expect(items).toHaveLength(2);
    expect(items[0]?.classes()).toContain('is-unread');
    expect(items[1]?.classes()).not.toContain('is-unread');
  });

  it('marks a notification read when it is opened, and goes to its pattern', async () => {
    const transport = inbox([notification(1, { patternId: PATTERN_ID })]);
    const { wrapper, harness } = await mountWithApp(NotificationsPage, { transport, routes });
    await settle();

    await wrapper.get('[data-testid="notification-item"]').trigger('click');
    await settle();

    const marked = harness.calls.filter((call) => call.operationId === 'markNotificationRead');
    expect(marked).toHaveLength(1);
    expect(marked[0]?.params.id).toBe('0190a000-0000-7000-8000-000000000001');
    expect(harness.router.currentRoute.value.path).toBe(`/pattern/${PATTERN_ID}`);
    // the list is re-fetched, so the row is no longer unread
    expect(wrapper.get('[data-testid="notification-item"]').classes()).not.toContain('is-unread');
  });

  it('does not call the API again for a notification that is already read', async () => {
    const transport = inbox([notification(1, { readAt: NOW.toISOString() })]);
    const { wrapper, harness } = await mountWithApp(NotificationsPage, { transport, routes });
    await settle();
    await wrapper.get('[data-testid="notification-item"]').trigger('click');
    await settle();
    expect(harness.calls.some((call) => call.operationId === 'markNotificationRead')).toBe(false);
  });

  it('"Read all" marks everything read and then disables itself', async () => {
    const transport = inbox([notification(1), notification(2)]);
    const { wrapper, harness } = await mountWithApp(NotificationsPage, { transport, routes });
    await settle();
    const button = wrapper.get('[data-testid="read-all"]');
    expect(button.attributes('disabled')).toBeUndefined();

    await button.trigger('click');
    await settle();
    expect(harness.calls.some((call) => call.operationId === 'markAllNotificationsRead')).toBe(
      true,
    );
    expect(wrapper.findAll('.is-unread')).toHaveLength(0);
    expect(wrapper.get('[data-testid="read-all"]').attributes('disabled')).toBeDefined();
  });

  it('shows the empty state, and a retryable error', async () => {
    const empty = await mountWithApp(NotificationsPage, { transport: inbox([]), routes });
    await settle();
    expect(empty.wrapper.get('[data-testid="empty-state"]').text()).toContain(
      'No notifications yet',
    );

    const failing: Transport = () => reply(500, errorBody('internal_error'));
    const broken = await mountWithApp(NotificationsPage, {
      transport: failing,
      routes,
      locale: 'ar',
    });
    await settle();
    expect(broken.wrapper.get('[data-testid="error-state"]').text()).toContain('حدث خطأ من جهتنا.');
  });
});

describe('groupNotifications', () => {
  it('puts only today’s notifications in the first group, newest first', () => {
    const now = new Date('2026-03-10T15:00:00');
    const groups = groupNotifications(
      [
        notification(1, { createdAt: '2026-03-09T23:59:00' }),
        notification(2, { createdAt: '2026-03-10T09:00:00' }),
        notification(3, { createdAt: '2026-03-10T14:00:00' }),
      ],
      now,
    );
    expect(groups.today.map((item) => item.title)).toEqual(['Title 3', 'Title 2']);
    expect(groups.earlier.map((item) => item.title)).toEqual(['Title 1']);
  });
});
