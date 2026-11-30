import { afterEach, describe, expect, it } from 'vitest';
import { flushPromises } from '@vue/test-utils';
import type { AdminRole } from '@amigurumi/contracts';
import {
  createHarness,
  failure,
  ok,
  settle,
  storageDump,
  type Handlers,
} from '../../shared/testing/harness.ts';
import { clearToasts, useToast } from '../../shared/composables/useToast.ts';
import { addFeatured, moveFeatured, removeFeatured, sameOrder, MAX_FEATURED } from './featured.ts';
import { isValidMinVersion, passwordStrength, validatePasswordChange } from './model.ts';
import SettingsPage from './pages/SettingsPage.vue';

const ids = (n: number) => `0198f0a0-0000-7000-8000-0000000000${String(n).padStart(2, '0')}`;

function pattern(n: number, status: 'published' | 'draft' = 'published') {
  return {
    id: ids(n),
    slug: `p-${n}`,
    locale: 'en',
    title: `Pattern ${n}`,
    summary: '',
    coverMediaId: null,
    categoryId: ids(90),
    tagIds: [],
    difficulty: 'easy',
    readingMinutes: 5,
    designer: { name: 'D', url: null },
    credits: [],
    protected: false,
    status,
    publishedAt: null,
    updatedAt: '2026-11-29T10:00:00.000Z',
    cover: null,
    scheduledFor: null,
    views: 0,
    completions: 0,
  };
}

function settings(overrides: Record<string, unknown> = {}) {
  return {
    featuredPatternIds: [] as string[],
    minSupportedAppVersion: '1.0.0',
    voiceReaderEnabled: true,
    updatedAt: '2026-11-30T09:00:00.000Z',
    ...overrides,
  };
}

const publishedList = (count: number) => (request: { query: Record<string, unknown> }) => {
  const search = typeof request.query.search === 'string' ? request.query.search.toLowerCase() : '';
  const all = Array.from({ length: count }, (_, i) => pattern(i + 1)).filter((p) =>
    p.title.toLowerCase().includes(search),
  );
  const pageSize = Number(request.query.pageSize ?? 20);
  const items = all.slice(0, pageSize);
  return ok({ items, page: 1, pageSize, total: all.length, hasMore: false });
};

function handlers(extra: Handlers = {}): Handlers {
  return {
    adminGetSettings: () => ok(settings()),
    adminListPatterns: publishedList(15),
    ...extra,
  };
}

async function mountSettings(role: AdminRole, extra: Handlers = {}) {
  const h = createHarness({ role, handlers: handlers(extra) });
  const wrapper = h.mountPage(SettingsPage);
  await flushPromises();
  await settle();
  return { h, wrapper };
}

afterEach(() => {
  document.body.innerHTML = '';
  clearToasts();
  localStorage.clear();
  sessionStorage.clear();
});

describe('password model', () => {
  it('grades strength without pretending to be a guarantee', () => {
    expect(passwordStrength('')).toBe('empty');
    expect(passwordStrength('short')).toBe('weak');
    expect(passwordStrength('abcdefghij')).toBe('fair');
    expect(passwordStrength('correct horse battery')).toBe('strong');
    expect(passwordStrength('Abcdef1!ghij')).toBe('strong');
  });

  it('enforces the contract minimum of 10 characters', () => {
    const base = { current: 'old-password', next: 'ninechars', confirm: 'ninechars' };
    expect(validatePasswordChange(base)).toEqual({ next: 'tooShort' });
    expect(
      validatePasswordChange({ ...base, next: 'tenchars!!!', confirm: 'tenchars!!!' }),
    ).toEqual({});
  });

  it('rejects an empty current password, a reused password and a mismatched confirmation', () => {
    expect(
      validatePasswordChange({ current: '', next: 'a-long-password', confirm: 'a-long-password' }),
    ).toEqual({
      current: 'currentRequired',
    });
    expect(
      validatePasswordChange({
        current: 'same-password-1',
        next: 'same-password-1',
        confirm: 'same-password-1',
      }),
    ).toEqual({ next: 'same' });
    expect(
      validatePasswordChange({
        current: 'old-password',
        next: 'a-long-password',
        confirm: 'a-long-passwor',
      }),
    ).toEqual({ confirm: 'mismatch' });
    expect(
      validatePasswordChange({ current: 'x', next: 'y'.repeat(129), confirm: 'y'.repeat(129) }),
    ).toEqual({
      next: 'tooLong',
    });
  });

  it('validates semantic versions with the contract rule', () => {
    expect(isValidMinVersion('1.2.3')).toBe(true);
    expect(isValidMinVersion(' 10.0.12 ')).toBe(true);
    for (const bad of ['1.2', 'v1.2.3', '1.2.3-beta', '', 'one.two.three']) {
      expect(isValidMinVersion(bad)).toBe(false);
    }
  });
});

describe('change password form', () => {
  const fill = async (
    wrapper: Awaited<ReturnType<typeof mountSettings>>['wrapper'],
    current: string,
    next: string,
    confirm = next,
  ) => {
    await wrapper.find('input[name="current-password"]').setValue(current);
    await wrapper.find('input[name="new-password"]').setValue(next);
    await wrapper.find('input[name="confirm-password"]').setValue(confirm);
    await wrapper.find('form[novalidate]').trigger('submit');
    await flushPromises();
    await settle();
  };
  // The password form is the first <form> on the page.
  const form = (wrapper: Awaited<ReturnType<typeof mountSettings>>['wrapper']) =>
    wrapper.find('#password-title').element.closest('section');

  it('refuses a short password on the client and never calls the API', async () => {
    const { h, wrapper } = await mountSettings('editor');
    await wrapper.find('input[name="current-password"]').setValue('old-password-1');
    await wrapper.find('input[name="new-password"]').setValue('short');
    await wrapper.find('input[name="confirm-password"]').setValue('short');
    wrapper
      .find('input[name="new-password"]')
      .element.closest('form')
      ?.dispatchEvent(new Event('submit', { cancelable: true }));
    await settle();
    expect(h.calls.some((c) => c.operationId === 'adminChangePassword')).toBe(false);
    expect(form(wrapper)?.textContent).toContain('Use at least 10 characters.');
    expect(form(wrapper)?.textContent).toContain('Too short');
  });

  it('changes the password, says other sessions were signed out and clears the fields', async () => {
    let body: unknown;
    const { wrapper } = await mountSettings('editor', {
      adminChangePassword: (request) => {
        body = request.body;
        return ok({ ok: true });
      },
    });
    const root = wrapper.find('input[name="new-password"]').element.closest('form');
    await wrapper.find('input[name="current-password"]').setValue('old-password-1');
    await wrapper.find('input[name="new-password"]').setValue('a-new-password-2');
    await wrapper.find('input[name="confirm-password"]').setValue('a-new-password-2');
    root?.dispatchEvent(new Event('submit', { cancelable: true }));
    await flushPromises();
    await settle();

    expect(body).toEqual({ currentPassword: 'old-password-1', newPassword: 'a-new-password-2' });
    const success = wrapper.find('[data-testid="password-success"]');
    expect(success.text()).toContain('Your other sessions were signed out');
    expect((wrapper.find('input[name="new-password"]').element as HTMLInputElement).value).toBe('');
    expect((wrapper.find('input[name="current-password"]').element as HTMLInputElement).value).toBe(
      '',
    );
    // Passwords are never persisted.
    const stored = storageDump();
    expect(stored).not.toContain('a-new-password-2');
    expect(stored).not.toContain('old-password-1');
  });

  it('maps a 400 with field details to translated field errors and clears the secrets', async () => {
    const { wrapper } = await mountSettings('owner', {
      adminChangePassword: () => ({
        status: 400,
        body: {
          error: {
            code: 'validation_failed',
            message: 'Current password is wrong',
            requestId: 'r1',
            details: [{ path: 'currentPassword', message: 'wrong' }],
          },
        },
      }),
    });
    await fill(wrapper, 'wrong-password', 'a-new-password-2');
    expect(form(wrapper)?.textContent).toContain('The current password is not correct.');
    // The server's English text is not shown.
    expect(form(wrapper)?.textContent).not.toContain('Current password is wrong');
    expect((wrapper.find('input[name="current-password"]').element as HTMLInputElement).value).toBe(
      '',
    );
    expect(wrapper.find('[data-testid="password-success"]').exists()).toBe(false);
  });

  it('maps a rejected new password and a rate limit', async () => {
    const rejected = await mountSettings('owner', {
      adminChangePassword: () => ({
        status: 400,
        body: {
          error: {
            code: 'validation_failed',
            message: 'x',
            requestId: 'r1',
            details: [{ path: 'newPassword', message: 'too weak' }],
          },
        },
      }),
    });
    await fill(rejected.wrapper, 'old-password-1', 'a-new-password-2');
    expect(form(rejected.wrapper)?.textContent).toContain('The new password was not accepted.');
    rejected.wrapper.unmount();

    const limited = await mountSettings('owner', {
      adminChangePassword: () => failure('rate_limited', 429),
    });
    await fill(limited.wrapper, 'old-password-1', 'a-new-password-2');
    expect(form(limited.wrapper)?.textContent).toContain(
      'Too many attempts. Please wait a moment.',
    );
    expect(limited.wrapper.find('[data-testid="password-success"]').exists()).toBe(false);
  });
});

describe('application settings', () => {
  const section = (wrapper: Awaited<ReturnType<typeof mountSettings>>['wrapper']) =>
    wrapper.find('#app-title').element.closest('section');
  const versionInput = (wrapper: Awaited<ReturnType<typeof mountSettings>>['wrapper']) =>
    wrapper.find('input[inputmode="decimal"]');

  it('shows the stored values and when they were last saved', async () => {
    const { wrapper } = await mountSettings('owner');
    expect((versionInput(wrapper).element as HTMLInputElement).value).toBe('1.0.0');
    expect(section(wrapper)?.textContent).toContain('Last saved');
  });

  it('says "never saved" when the server has no update time', async () => {
    const { wrapper } = await mountSettings('owner', {
      adminGetSettings: () => ok(settings({ updatedAt: null })),
    });
    expect(section(wrapper)?.textContent).toContain('Never saved');
  });

  it('validates the version before saving', async () => {
    const { h, wrapper } = await mountSettings('owner');
    const input = versionInput(wrapper);
    await input.setValue('1.2');
    section(wrapper)
      ?.querySelector('form')
      ?.dispatchEvent(new Event('submit', { cancelable: true }));
    await settle();
    expect(h.calls.some((c) => c.operationId === 'adminUpdateSettings')).toBe(false);
    expect(section(wrapper)?.textContent).toContain('Enter a version like 1.2.3.');
  });

  it('saves a changed version and the voice-reader switch (owners)', async () => {
    let body: unknown;
    const { wrapper } = await mountSettings('owner', {
      adminUpdateSettings: (request) => {
        body = request.body;
        return ok(settings({ minSupportedAppVersion: '1.4.0', voiceReaderEnabled: false }));
      },
    });
    await versionInput(wrapper).setValue('1.4.0');
    section(wrapper)?.querySelector<HTMLButtonElement>('[role="switch"]')?.click();
    await settle();
    section(wrapper)
      ?.querySelector('form')
      ?.dispatchEvent(new Event('submit', { cancelable: true }));
    await flushPromises();
    await settle();
    expect(body).toEqual({ minSupportedAppVersion: '1.4.0', voiceReaderEnabled: false });
    expect(useToast().toasts.value.map((t) => t.message)).toContain('Settings saved');
  });

  it('does not report success when the update fails', async () => {
    const { wrapper } = await mountSettings('owner', {
      adminUpdateSettings: () => failure('unavailable', 503),
    });
    await versionInput(wrapper).setValue('1.4.0');
    section(wrapper)
      ?.querySelector('form')
      ?.dispatchEvent(new Event('submit', { cancelable: true }));
    await flushPromises();
    await settle();
    expect(section(wrapper)?.textContent).toContain('The service is temporarily unavailable.');
    expect(useToast().toasts.value).toHaveLength(0);
  });

  it.each(['editor', 'analyst'] as const)('is read-only for %s', async (role) => {
    const { wrapper } = await mountSettings(role);
    expect((versionInput(wrapper).element as HTMLInputElement).disabled).toBe(true);
    expect(section(wrapper)?.textContent).toContain('Only owners can change application settings.');
    expect(section(wrapper)?.querySelector('button[type="submit"]')).toBeNull();
  });
});

describe('featured patterns model', () => {
  it('adds at the end, ignores duplicates and stops at ten', () => {
    expect(addFeatured(['a'], 'b')).toEqual(['a', 'b']);
    expect(addFeatured(['a'], 'a')).toEqual(['a']);
    const full = Array.from({ length: MAX_FEATURED }, (_, i) => `p${i}`);
    expect(addFeatured(full, 'extra')).toEqual(full);
  });

  it('moves up and down but never past the ends', () => {
    expect(moveFeatured(['a', 'b', 'c'], 1, -1)).toEqual(['b', 'a', 'c']);
    expect(moveFeatured(['a', 'b', 'c'], 1, 1)).toEqual(['a', 'c', 'b']);
    expect(moveFeatured(['a', 'b'], 0, -1)).toEqual(['a', 'b']);
    expect(moveFeatured(['a', 'b'], 1, 1)).toEqual(['a', 'b']);
  });

  it('removes and compares order', () => {
    expect(removeFeatured(['a', 'b'], 'a')).toEqual(['b']);
    expect(sameOrder(['a', 'b'], ['a', 'b'])).toBe(true);
    expect(sameOrder(['a', 'b'], ['b', 'a'])).toBe(false);
  });
});

describe('featured patterns editor', () => {
  const card = (wrapper: Awaited<ReturnType<typeof mountSettings>>['wrapper']) =>
    wrapper.find('#featured');
  const titles = (wrapper: Awaited<ReturnType<typeof mountSettings>>['wrapper']) =>
    card(wrapper)
      .findAll('[data-testid="featured-list"] .row__title')
      .map((t) => t.text());
  const addButton = (
    wrapper: Awaited<ReturnType<typeof mountSettings>>['wrapper'],
    title: string,
  ) => card(wrapper).find(`button[aria-label="Add ${title}"]`);
  const saveButton = (wrapper: Awaited<ReturnType<typeof mountSettings>>['wrapper']) =>
    card(wrapper)
      .findAll('button')
      .find((b) => b.text() === 'Save featured patterns');

  it('lists the featured patterns in order with their titles and the count', async () => {
    const { wrapper } = await mountSettings('editor', {
      adminGetSettings: () => ok(settings({ featuredPatternIds: [ids(3), ids(1)] })),
    });
    expect(titles(wrapper)).toEqual(['Pattern 3', 'Pattern 1']);
    expect(card(wrapper).find('[data-testid="featured-count"]').text()).toBe('2 of 10 selected');
  });

  it('adds from the published picker, reorders, and saves the exact order', async () => {
    let body: unknown;
    const { wrapper } = await mountSettings('editor', {
      adminSetFeaturedPatterns: (request) => {
        body = request.body;
        return ok(settings({ featuredPatternIds: [ids(2), ids(1)] }));
      },
    });
    await addButton(wrapper, 'Pattern 1').trigger('click');
    await addButton(wrapper, 'Pattern 2').trigger('click');
    expect(titles(wrapper)).toEqual(['Pattern 1', 'Pattern 2']);
    expect(saveButton(wrapper)?.attributes('disabled')).toBeUndefined();

    await card(wrapper).find('button[aria-label="Move Pattern 2 up"]').trigger('click');
    expect(titles(wrapper)).toEqual(['Pattern 2', 'Pattern 1']);
    await saveButton(wrapper)?.trigger('click');
    await flushPromises();
    await settle();
    expect(body).toEqual({ patternIds: [ids(2), ids(1)] });
    expect(useToast().toasts.value.map((t) => t.message)).toContain('Featured patterns saved');
  });

  it('cannot add more than ten and says so', async () => {
    const full = Array.from({ length: 10 }, (_, i) => ids(i + 1));
    const { wrapper } = await mountSettings('editor', {
      adminGetSettings: () => ok(settings({ featuredPatternIds: full })),
    });
    expect(card(wrapper).text()).toContain('10 of 10 selected');
    expect(card(wrapper).text()).toContain('You can feature up to 10 patterns');
    expect(addButton(wrapper, 'Pattern 11').attributes('disabled')).toBeDefined();
    // Removing one frees a slot.
    await card(wrapper).find('button[aria-label="Remove Pattern 10"]').trigger('click');
    expect(addButton(wrapper, 'Pattern 11').attributes('disabled')).toBeUndefined();
  });

  it('searches published patterns on the server', async () => {
    const { h, wrapper } = await mountSettings('editor');
    await card(wrapper).find('input[type="search"]').setValue('Pattern 12');
    await new Promise((r) => setTimeout(r, 350));
    await flushPromises();
    await settle();
    const last = h.calls.filter((c) => c.operationId === 'adminListPatterns').at(-1)
      ?.query as Record<string, unknown>;
    expect(last).toMatchObject({ status: 'published', search: 'Pattern 12' });
  });

  it('explains a 400 (a pattern is no longer published), refreshes and does not claim success', async () => {
    const { h, wrapper } = await mountSettings('editor', {
      adminGetSettings: () => ok(settings({ featuredPatternIds: [ids(1)] })),
      adminSetFeaturedPatterns: () => failure('validation_failed', 400),
    });
    await addButton(wrapper, 'Pattern 2').trigger('click');
    const before = h.calls.filter((c) => c.operationId === 'adminListPatterns').length;
    await saveButton(wrapper)?.trigger('click');
    await flushPromises();
    await settle();
    expect(card(wrapper).find('[role="alert"]').text()).toContain('no longer published');
    expect(h.calls.filter((c) => c.operationId === 'adminListPatterns').length).toBeGreaterThan(
      before,
    );
    expect(useToast().toasts.value).toHaveLength(0);
    // Their edits survive so they can fix the list.
    expect(titles(wrapper)).toEqual(['Pattern 1', 'Pattern 2']);
  });

  it('flags a featured pattern that is not published any more', async () => {
    const { wrapper } = await mountSettings('editor', {
      adminGetSettings: () => ok(settings({ featuredPatternIds: [ids(77)] })),
      adminGetPattern: () =>
        ok({
          ...pattern(77, 'draft'),
          article: {},
          media: {},
          createdByAdminId: ids(90),
          createdAt: '2026-01-01T00:00:00.000Z',
        }),
    });
    expect(card(wrapper).text()).toContain('No longer published');
  });

  it('is read-only for analysts', async () => {
    const { wrapper } = await mountSettings('analyst', {
      adminGetSettings: () => ok(settings({ featuredPatternIds: [ids(1)] })),
    });
    expect(card(wrapper).text()).toContain(
      'Only owners and editors can change the featured patterns.',
    );
    expect(card(wrapper).find('input[type="search"]').exists()).toBe(false);
    expect(saveButton(wrapper)).toBeUndefined();
    expect(card(wrapper).find('button[aria-label^="Remove"]').exists()).toBe(false);
  });

  it('shows an empty state explaining the fallback', async () => {
    const { wrapper } = await mountSettings('editor');
    expect(card(wrapper).text()).toContain('Nothing is featured');
  });
});
