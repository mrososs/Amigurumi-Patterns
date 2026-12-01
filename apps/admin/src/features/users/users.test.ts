import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { flushPromises } from '@vue/test-utils';
import type { AdminRole } from '@amigurumi/contracts';
import {
  adminFixture,
  createHarness,
  ok,
  setViewport,
  settle,
  type Handlers,
} from '../../shared/testing/harness.ts';
import { clearToasts } from '../../shared/composables/useToast.ts';
import UsersPage from './pages/UsersPage.vue';

const READER_ID = '0198f0a0-0000-7000-8000-00000000e001';

const reader = (status: 'active' | 'suspended' = 'active') => ({
  id: READER_ID,
  email: 'mariam@example.test',
  displayName: 'Mariam Hassan',
  locale: 'ar',
  status,
  createdAt: '2026-03-12T10:00:00.000Z',
  lastActiveAt: '2026-11-29T10:00:00.000Z',
  completedPatterns: 12,
});

function handlers(status: 'active' | 'suspended' = 'active', extra: Handlers = {}): Handlers {
  return {
    adminListUsers: () =>
      ok({ items: [reader(status)], page: 1, pageSize: 20, total: 1, hasMore: false }),
    adminListAdmins: () =>
      ok({
        items: [
          adminFixture('owner'),
          adminFixture('editor', {
            id: '0198f0a0-0000-7000-8000-00000000a002',
            displayName: 'Ed',
            email: 'ed@amigurumi.test',
          }),
        ],
      }),
    ...extra,
  };
}

async function mountPage(
  role: AdminRole,
  extra?: Handlers,
  status: 'active' | 'suspended' = 'active',
) {
  const h = createHarness({ role, handlers: handlers(status, extra) });
  const wrapper = h.mountPage(UsersPage);
  await flushPromises();
  await settle();
  return { h, wrapper };
}

const PRIVATE_WORDS = /note|highlight|favou?rite|reminder|progress|bookmark/i;

describe('UsersPage: readers see account facts only', () => {
  beforeEach(() => {
    setViewport(true);
  });
  afterEach(() => {
    document.body.innerHTML = '';
    clearToasts();
  });

  it('lists exactly the account columns, with no private reading data', async () => {
    const { wrapper } = await mountPage('owner');
    const headers = wrapper.findAll('thead th').map((th) => th.text());
    expect(headers).toEqual(['Name', 'Email', 'Language', 'Registered', 'Status', 'Last active']);

    await wrapper.find('.who').trigger('click');
    await settle();
    const detail = wrapper.find('aside');
    expect(detail.text()).toContain('Completed patterns');
    // The only mention of private data is the explanation that it is not shown.
    const withoutPrivacyNote = detail.text().replace(/Personal reading data is private[^.]*\./, '');
    expect(withoutPrivacyNote).not.toMatch(PRIVATE_WORDS);
    expect(wrapper.text()).toContain('are private to each reader and are never shown here');
  });

  it('only calls the reader-list operation: no route can expose private content', async () => {
    const { h } = await mountPage('owner');
    const operations = new Set(h.calls.map((c) => c.operationId));
    for (const op of operations) {
      expect(op).toMatch(/^admin(ListUsers|ListAdmins)$/);
    }
  });

  it('lets an owner suspend a reader after confirming', async () => {
    let body: unknown;
    let id: string | undefined;
    const { h, wrapper } = await mountPage('owner', {
      adminUpdateUserStatus: (request) => {
        body = request.body;
        id = request.params.id;
        return ok({ ...reader('suspended') });
      },
    });
    await wrapper.find('.who').trigger('click');
    await settle();
    const suspend = wrapper
      .findAll('aside button')
      .find((b) => b.text().includes('Suspend account'));
    await suspend?.trigger('click');
    await settle();
    expect(h.calls.some((c) => c.operationId === 'adminUpdateUserStatus')).toBe(false);

    const confirm = [
      ...document.body.querySelectorAll<HTMLButtonElement>('[role="dialog"] button'),
    ].find((b) => b.textContent.includes('Suspend account'));
    confirm?.click();
    await flushPromises();
    await settle();
    expect(id).toBe(READER_ID);
    expect(body).toEqual({ status: 'suspended' });
  });

  it('offers reactivation for a suspended reader', async () => {
    const { wrapper } = await mountPage('owner', {}, 'suspended');
    await wrapper.find('.who').trigger('click');
    await settle();
    expect(wrapper.find('aside').text()).toContain('Reactivate account');
    expect(wrapper.find('aside').text()).not.toContain('Suspend account');
  });

  it.each(['editor', 'analyst'] as const)(
    'hides suspend and the admin team from %s',
    async (role) => {
      const { wrapper } = await mountPage(role);
      await wrapper.find('.who').trigger('click');
      await settle();
      expect(wrapper.find('aside').text()).not.toContain('Suspend account');
      expect(wrapper.find('aside').text()).toContain(
        'Only owners can suspend or reactivate accounts.',
      );
      expect(wrapper.text()).not.toContain('Admin team');
    },
  );
});

describe('UsersPage: admin team (owners)', () => {
  beforeEach(() => {
    setViewport(true);
  });
  afterEach(() => {
    document.body.innerHTML = '';
    clearToasts();
  });

  async function openTeam(extra?: Handlers) {
    const ctx = await mountPage('owner', extra);
    const tab = ctx.wrapper.findAll('.adm-tab').find((b) => b.text() === 'Admin team');
    await tab?.trigger('click');
    await flushPromises();
    await settle();
    return ctx;
  }

  it('changes a role through the API and never lets someone edit their own', async () => {
    let patched: { id?: string; body?: unknown } = {};
    const { wrapper } = await openTeam({
      adminUpdateAdmin: (request) => {
        patched = { id: request.params.id, body: request.body };
        return ok(adminFixture('analyst'));
      },
    });
    const selects = wrapper.findAll('select.role');
    expect(selects[0]?.attributes('disabled')).toBeDefined(); // the signed-in owner
    expect(selects[1]?.attributes('disabled')).toBeUndefined();

    await selects[1]?.setValue('analyst');
    await flushPromises();
    await settle();
    expect(patched.id).toBe('0198f0a0-0000-7000-8000-00000000a002');
    expect(patched.body).toEqual({ role: 'analyst' });
  });

  it('validates the invitation with the contract schema, then sends it', async () => {
    let invited: unknown;
    const { h, wrapper } = await openTeam({
      adminInviteAdmin: (request) => {
        invited = request.body;
        return ok(adminFixture('editor'), 201);
      },
    });
    const invite = wrapper.findAll('button').find((b) => b.text().includes('Invite admin'));
    await invite?.trigger('click');
    await settle();

    const form = document.body.querySelector('form');
    form?.dispatchEvent(new Event('submit', { cancelable: true }));
    await settle();
    expect(h.calls.some((c) => c.operationId === 'adminInviteAdmin')).toBe(false);
    expect(document.body.querySelectorAll('[aria-invalid="true"]').length).toBe(2);

    const [name, email] = [...document.body.querySelectorAll<HTMLInputElement>('form input')];
    if (!name || !email) throw new Error('invite fields missing');
    name.value = 'New Editor';
    name.dispatchEvent(new Event('input'));
    email.value = 'new@amigurumi.test';
    email.dispatchEvent(new Event('input'));
    form?.dispatchEvent(new Event('submit', { cancelable: true }));
    await flushPromises();
    await settle();
    expect(invited).toEqual({
      email: 'new@amigurumi.test',
      displayName: 'New Editor',
      role: 'editor',
    });
  });
});
