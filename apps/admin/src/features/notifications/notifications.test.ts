import { afterEach, describe, expect, it } from 'vitest';
import { flushPromises } from '@vue/test-utils';
import { createHarness, ok, settle, type Handlers } from '../../shared/testing/harness.ts';
import { clearToasts, useToast } from '../../shared/composables/useToast.ts';
import {
  BODY_LIMIT,
  TITLE_LIMIT,
  emptyCompose,
  matchesTab,
  toBroadcastInput,
  validateCompose,
} from './model.ts';
import NotificationsPage from './pages/NotificationsPage.vue';

const NOW = new Date('2026-12-01T10:00:00');
const form = (over = {}) => ({
  ...emptyCompose(),
  title: 'New pattern',
  body: 'Fresh today',
  ...over,
});

describe('broadcast compose model', () => {
  it('needs a title and a message', () => {
    expect(validateCompose(emptyCompose(), 'draft', NOW)).toEqual({
      title: 'titleRequired',
      body: 'messageRequired',
    });
    expect(validateCompose(form(), 'draft', NOW)).toEqual({});
  });

  it('enforces the character counters', () => {
    expect(validateCompose(form({ title: 'x'.repeat(TITLE_LIMIT + 1) }), 'send', NOW).title).toBe(
      'invalid',
    );
    expect(validateCompose(form({ body: 'x'.repeat(BODY_LIMIT + 1) }), 'send', NOW).body).toBe(
      'invalid',
    );
    expect(validateCompose(form({ title: 'x'.repeat(TITLE_LIMIT) }), 'send', NOW)).toEqual({});
  });

  it('only schedules for a time in the future', () => {
    expect(validateCompose(form(), 'schedule', NOW).scheduleAt).toBe('past');
    expect(
      validateCompose(form({ scheduleAt: '2026-12-01T09:00' }), 'schedule', NOW).scheduleAt,
    ).toBe('past');
    expect(validateCompose(form({ scheduleAt: '2026-12-02T09:00' }), 'schedule', NOW)).toEqual({});
  });

  it('builds the request: schedule time only when scheduling, null pattern when none is linked', () => {
    const base = toBroadcastInput(form({ audience: 'ar' }), 'send');
    expect(base).toEqual({
      title: 'New pattern',
      body: 'Fresh today',
      audience: 'ar',
      patternId: null,
      scheduledFor: null,
    });
    const scheduled = toBroadcastInput(form({ scheduleAt: '2026-12-02T09:00' }), 'schedule');
    expect(scheduled.scheduledFor).toMatch(/^2026-12-0\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
  });

  it('groups history by status', () => {
    expect(matchesTab('draft', 'drafts')).toBe(true);
    expect(matchesTab('sent', 'sent')).toBe(true);
    expect(matchesTab('cancelled', 'all')).toBe(true);
    expect(matchesTab('cancelled', 'sent')).toBe(false);
  });
});

const BROADCAST_ID = '0198f0a0-0000-7000-8000-00000000f001';
const broadcast = (status: 'draft' | 'scheduled' | 'sent') => ({
  id: BROADCAST_ID,
  title: 'Weekend makes',
  body: 'Baskets',
  audience: 'all',
  patternId: null,
  status,
  scheduledFor: status === 'scheduled' ? '2026-12-05T10:00:00.000Z' : null,
  sentAt: status === 'sent' ? '2026-11-24T09:00:00.000Z' : null,
  createdAt: '2026-11-20T09:00:00.000Z',
});

function handlers(extra: Handlers = {}): Handlers {
  return {
    adminListBroadcasts: () =>
      ok({ items: [broadcast('scheduled')], page: 1, pageSize: 100, total: 1, hasMore: false }),
    adminListPatterns: () => ok({ items: [], page: 1, pageSize: 100, total: 0, hasMore: false }),
    ...extra,
  };
}

describe('NotificationsPage', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    clearToasts();
  });

  async function mountPage(role: 'owner' | 'editor' | 'analyst', extra?: Handlers) {
    const h = createHarness({ role, handlers: handlers(extra) });
    const wrapper = h.mountPage(NotificationsPage);
    await flushPromises();
    await settle();
    return { h, wrapper };
  }

  it('shows live character counters and a phone preview of what is typed', async () => {
    const { wrapper } = await mountPage('editor');
    expect(wrapper.text()).toContain('0 / 60');
    await wrapper.find('input.adm-input').setValue('Hello readers');
    expect(wrapper.text()).toContain('13 / 60');
    expect(wrapper.find('.note__title').text()).toBe('Hello readers');
  });

  it('refuses to send an empty notification', async () => {
    const { h, wrapper } = await mountPage('editor');
    await wrapper.find('form').trigger('submit');
    await settle();
    expect(h.calls.some((c) => c.operationId === 'adminCreateBroadcast')).toBe(false);
    expect(wrapper.text()).toContain('Add a title.');
    expect(wrapper.text()).toContain('Add a message.');
  });

  it('creates then sends a notification for "Send now"', async () => {
    const { h, wrapper } = await mountPage('editor', {
      adminCreateBroadcast: () => ok(broadcast('draft'), 201),
      adminSendBroadcast: () => ok(broadcast('sent')),
    });
    await wrapper.find('input.adm-input').setValue('New pattern');
    await wrapper.find('textarea').setValue('Fresh today');
    await wrapper.find('form').trigger('submit');
    await flushPromises();
    await settle();
    const ops = h.calls
      .map((c) => c.operationId)
      .filter((o) => o.startsWith('adminCreate') || o.startsWith('adminSend'));
    expect(ops).toEqual(['adminCreateBroadcast', 'adminSendBroadcast']);
    expect(useToast().toasts.value.map((t) => t.message)).toContain('Notification sent');
  });

  it('cancels a scheduled notification only after confirmation', async () => {
    const { h, wrapper } = await mountPage('editor', {
      adminCancelBroadcast: () => ok({ ...broadcast('scheduled'), status: 'cancelled' }),
    });
    const cancel = wrapper.findAll('tbody button').find((b) => b.text() === 'Cancel');
    await cancel?.trigger('click');
    await settle();
    expect(h.calls.some((c) => c.operationId === 'adminCancelBroadcast')).toBe(false);
    const confirm = [
      ...document.body.querySelectorAll<HTMLButtonElement>('[role="dialog"] button'),
    ].find((b) => b.textContent.includes('Cancel notification'));
    confirm?.click();
    await flushPromises();
    await settle();
    expect(h.calls.some((c) => c.operationId === 'adminCancelBroadcast')).toBe(true);
  });

  it('is read-only for analysts', async () => {
    const { wrapper } = await mountPage('analyst');
    expect(wrapper.find('form').exists()).toBe(false);
    expect(wrapper.text()).toContain('Only owners and editors can send notifications.');
    expect(wrapper.text()).toContain('Weekend makes');
  });
});
