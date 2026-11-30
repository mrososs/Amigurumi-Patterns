import { afterEach, describe, expect, it } from 'vitest';
import { flushPromises } from '@vue/test-utils';
import type { AdminRole } from '@amigurumi/contracts';
import {
  createHarness,
  failure,
  ok,
  settle,
  type Handler,
  type Handlers,
} from '../../shared/testing/harness.ts';
import { clearToasts, useToast } from '../../shared/composables/useToast.ts';
import PatternsPage from './pages/PatternsPage.vue';

const CATEGORY_ID = '0198f0a0-0000-7000-8000-00000000c001';

function row(n: number, status: 'published' | 'draft' | 'archived' = 'published') {
  return {
    id: `0198f0a0-0000-7000-8000-0000000000${String(n).padStart(2, '0')}`,
    slug: `pattern-${n}`,
    locale: 'en',
    title: `Pattern ${n}`,
    summary: '',
    coverMediaId: null,
    categoryId: CATEGORY_ID,
    tagIds: [],
    difficulty: 'easy',
    readingMinutes: 10,
    designer: { name: 'Designer', url: null },
    credits: [],
    protected: false,
    status,
    publishedAt: null,
    updatedAt: '2026-11-29T10:00:00.000Z',
    cover: null,
    scheduledFor: null,
    views: 100 + n,
    completions: 10,
  };
}

const listPatterns: Handler = (request) => {
  const query = request.query as { page: number; pageSize: number; status?: string };
  const total = query.pageSize === 1 ? 45 : 45;
  const items =
    query.pageSize === 1
      ? [row(1)]
      : Array.from({ length: 3 }, (_, i) => row(i + 1 + (query.page - 1) * 3));
  return ok({
    items,
    page: query.page,
    pageSize: query.pageSize,
    total,
    hasMore: query.page * query.pageSize < total,
  });
};

function handlers(extra: Handlers = {}): Handlers {
  return {
    adminListPatterns: listPatterns,
    listCategories: () =>
      ok({
        items: [
          {
            id: CATEGORY_ID,
            slug: 'animals',
            name: { ar: 'حيوانات', en: 'Animals' },
            description: null,
            coverMediaId: null,
            sortOrder: 0,
            patternCount: 3,
          },
        ],
      }),
    adminListMedia: () => ok({ items: [], page: 1, pageSize: 100, total: 0, hasMore: false }),
    ...extra,
  };
}

const listCalls = (calls: { operationId: string; query: unknown }[]) =>
  calls
    .filter((c) => c.operationId === 'adminListPatterns')
    .map((c) => c.query as Record<string, unknown>)
    .filter((q) => q.pageSize !== 1);

async function mountPage(role: AdminRole, extra: Handlers = {}) {
  const h = createHarness({ role, handlers: handlers(extra) });
  const wrapper = h.mountPage(PatternsPage);
  await flushPromises();
  await settle();
  return { h, wrapper };
}

afterEach(() => {
  document.body.innerHTML = '';
  clearToasts();
});

describe('patterns table: server-side filters, sort and pagination', () => {
  it('loads the first page sorted by last update and shows the counts', async () => {
    const { h, wrapper } = await mountPage('owner');
    expect(listCalls(h.calls)[0]).toMatchObject({ page: 1, pageSize: 20, sort: 'updated' });
    expect(wrapper.findAll('tbody tr')).toHaveLength(3);
    expect(wrapper.text()).toContain('45 patterns');
    expect(wrapper.find('table caption').text()).toBe('Patterns');
  });

  it('asks the server for a status tab and goes back to page 1', async () => {
    const { h, wrapper } = await mountPage('owner');
    await wrapper.find('button[aria-label="Page 2"]').trigger('click');
    await settle();
    expect(listCalls(h.calls).at(-1)).toMatchObject({ page: 2 });

    const draftTab = wrapper.findAll('.adm-tab').find((b) => b.text().startsWith('Draft'));
    await draftTab?.trigger('click');
    await flushPromises();
    await settle();
    const last = listCalls(h.calls).at(-1);
    expect(last).toMatchObject({ page: 1, status: 'draft' });
    expect(draftTab?.attributes('aria-pressed')).toBe('true');
  });

  it('debounces the search box and sends it as a query parameter', async () => {
    const { h, wrapper } = await mountPage('owner');
    const before = listCalls(h.calls).length;
    await wrapper.find('input[type="search"]').setValue('ell');
    await wrapper.find('input[type="search"]').setValue('ellie');
    await settle();
    expect(listCalls(h.calls)).toHaveLength(before);
    await new Promise((r) => setTimeout(r, 350));
    await flushPromises();
    await settle();
    expect(listCalls(h.calls).at(-1)).toMatchObject({ search: 'ellie', page: 1 });
  });

  it('sorts by clicking a sortable header and reflects it with aria-sort', async () => {
    const { h, wrapper } = await mountPage('owner');
    const views = wrapper.findAll('thead th').find((th) => th.text().includes('Views'));
    expect(views?.attributes('aria-sort')).toBe('none');
    await views?.find('button').trigger('click');
    await flushPromises();
    await settle();
    expect(listCalls(h.calls).at(-1)).toMatchObject({ sort: 'views' });
    expect(views?.attributes('aria-sort')).toBe('descending');
  });

  it('filters by language and category with the API parameter names', async () => {
    const { h, wrapper } = await mountPage('owner');
    const selects = wrapper.findAll('select');
    await selects[0]?.setValue('ar');
    await selects[1]?.setValue(CATEGORY_ID);
    await flushPromises();
    await settle();
    expect(listCalls(h.calls).at(-1)).toMatchObject({ locale: 'ar', categoryId: CATEGORY_ID });
  });

  it('shows an empty state with a way to clear filters when nothing matches', async () => {
    const { wrapper } = await mountPage('owner', {
      adminListPatterns: (request) => {
        const q = request.query as { page: number; pageSize: number; status?: string };
        return ok({ items: [], page: 1, pageSize: q.pageSize, total: 0, hasMore: false });
      },
    });
    await wrapper.find('.adm-tab:nth-child(3)').trigger('click');
    await flushPromises();
    await settle();
    expect(wrapper.text()).toContain('No results match these filters');
    expect(wrapper.text()).toContain('Clear filters');
  });

  it('shows a retryable error state when the list cannot be loaded', async () => {
    const { wrapper } = await mountPage('owner', {
      adminListPatterns: () => failure('internal_error', 500),
    });
    expect(wrapper.text()).toContain('Could not load patterns');
    expect(wrapper.text()).toContain('Try again');
  });
});

describe('patterns table: role-aware actions and delete confirmation', () => {
  async function openDeleteDialog(extra: Handlers = {}) {
    const ctx = await mountPage('owner', extra);
    await ctx.wrapper.find('.rowmenu button').trigger('click');
    const item = [...document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((i) =>
      i.textContent.includes('Delete'),
    );
    item?.click();
    await settle();
    return ctx;
  }
  const dialog = () => document.body.querySelector<HTMLElement>('[role="dialog"]');
  const button = (text: string) =>
    [...document.body.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find((b) =>
      b.textContent.includes(text),
    );

  it('opens the confirmation with the pattern title and deletes nothing until confirmed', async () => {
    const { h } = await openDeleteDialog();
    expect(dialog()?.textContent).toContain('“Pattern 1” will be removed');
    expect(h.calls.some((c) => c.operationId === 'adminDeletePattern')).toBe(false);
  });

  it('cancel closes the dialog without calling the API', async () => {
    const { h } = await openDeleteDialog();
    button('Cancel')?.click();
    await settle();
    expect(dialog()).toBeNull();
    expect(h.calls.some((c) => c.operationId === 'adminDeletePattern')).toBe(false);
  });

  it('confirm deletes by id, closes the dialog and refetches the list', async () => {
    let deleted: string | undefined;
    const { h } = await openDeleteDialog({
      adminDeletePattern: (request) => {
        deleted = request.params.id;
        return ok({ ok: true });
      },
    });
    const before = listCalls(h.calls).length;
    button('Delete permanently')?.click();
    await flushPromises();
    await settle();
    expect(deleted).toBe('0198f0a0-0000-7000-8000-000000000001');
    expect(dialog()).toBeNull();
    expect(listCalls(h.calls).length).toBeGreaterThan(before);
    expect(useToast().toasts.value.map((t) => t.message)).toContain('Pattern deleted');
  });

  it('keeps the dialog open with a permission message when the API answers 403', async () => {
    await openDeleteDialog({ adminDeletePattern: () => failure('forbidden', 403) });
    button('Delete permanently')?.click();
    await flushPromises();
    await settle();
    expect(dialog()).not.toBeNull();
    expect(dialog()?.querySelector('[role="alert"]')?.textContent).toBe(
      'You do not have permission to delete patterns.',
    );
  });

  it('explains a 409 conflict and offers to archive instead', async () => {
    await openDeleteDialog({ adminDeletePattern: () => failure('conflict', 409) });
    button('Delete permanently')?.click();
    await flushPromises();
    await settle();
    expect(dialog()?.querySelector('[role="alert"]')?.textContent).toContain('Unpublish it first');
    expect(button('Archive instead')).toBeDefined();
  });

  it('hides delete for editors and the edit action for analysts', async () => {
    const editor = await mountPage('editor');
    // Editors may unpublish and archive, but the menu never offers delete.
    await editor.wrapper.find('.rowmenu button').trigger('click');
    const items = [...document.body.querySelectorAll('[role="menuitem"]')].map((i) =>
      i.textContent.trim(),
    );
    expect(items).toEqual(['Unpublish', 'Archive']);
    expect(editor.wrapper.find('a[aria-label^="Edit"]').exists()).toBe(true);
    editor.wrapper.unmount();

    const analyst = await mountPage('analyst');
    expect(analyst.wrapper.find('a[aria-label^="Edit"]').exists()).toBe(false);
    expect(analyst.wrapper.find('a[aria-label^="Preview"]').exists()).toBe(true);
    expect(analyst.wrapper.text()).not.toContain('New pattern');
  });

  it('links rows to the editor and preview routes', async () => {
    const { wrapper } = await mountPage('owner');
    const hrefs = wrapper.findAll('tbody tr:first-child a').map((a) => a.attributes('href'));
    expect(hrefs).toContain('/patterns/0198f0a0-0000-7000-8000-000000000001/edit');
    expect(hrefs).toContain('/patterns/0198f0a0-0000-7000-8000-000000000001/preview');
  });
});

describe('archive and restore', () => {
  const dialog = () => document.body.querySelector<HTMLElement>('[role="dialog"]');
  const button = (text: string) =>
    [...document.body.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find((b) =>
      b.textContent.includes(text),
    );
  const menuItem = (text: string) =>
    [...document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((i) =>
      i.textContent.includes(text),
    );

  /** First row is published, second is archived. */
  const mixed: Handler = (request) => {
    const query = request.query as { page: number; pageSize: number };
    const items = query.pageSize === 1 ? [row(1)] : [row(1), row(2, 'archived')];
    return ok({ items, page: 1, pageSize: query.pageSize, total: 2, hasMore: false });
  };

  async function open(role: AdminRole, rowIndex: number, extra: Handlers = {}) {
    const ctx = await mountPage(role, { adminListPatterns: mixed, ...extra });
    const menus = ctx.wrapper.findAll('.rowmenu button');
    await menus[rowIndex]?.trigger('click');
    return ctx;
  }

  it('archives after a confirmation that explains what archiving means', async () => {
    let archived: string | undefined;
    const { h } = await open('editor', 0, {
      adminArchivePattern: (request) => {
        archived = request.params.id;
        return ok({ ...row(1, 'archived') });
      },
    });
    menuItem('Archive')?.click();
    await settle();
    const text = dialog()?.textContent ?? '';
    expect(text).toContain('hidden from readers');
    expect(text).toContain('Nothing is deleted');
    expect(text).toContain('readers’ own notes stay with the readers');
    // The explanation never claims administrators can see reader notes.
    expect(text).not.toMatch(/admin(istrator)?s? (can|may) (see|read|view)/i);
    expect(h.calls.some((c) => c.operationId === 'adminArchivePattern')).toBe(false);

    const before = listCalls(h.calls).length;
    button('Archive pattern')?.click();
    await flushPromises();
    await settle();
    expect(archived).toBe('0198f0a0-0000-7000-8000-000000000001');
    expect(dialog()).toBeNull();
    expect(listCalls(h.calls).length).toBeGreaterThan(before);
    expect(useToast().toasts.value.map((t) => t.message)).toContain('Pattern archived');
  });

  it('cancelling the archive confirmation changes nothing', async () => {
    const { h } = await open('owner', 0);
    menuItem('Archive')?.click();
    await settle();
    button('Cancel')?.click();
    await settle();
    expect(dialog()).toBeNull();
    expect(h.calls.some((c) => c.operationId === 'adminArchivePattern')).toBe(false);
  });

  it('keeps the dialog open with a message when archiving is refused', async () => {
    await open('editor', 0, { adminArchivePattern: () => failure('forbidden', 403) });
    menuItem('Archive')?.click();
    await settle();
    button('Archive pattern')?.click();
    await flushPromises();
    await settle();
    expect(dialog()).not.toBeNull();
    expect(dialog()?.querySelector('[role="alert"]')?.textContent).toBe(
      'Only owners and editors can archive patterns.',
    );
  });

  it('never shows archive as done when the server is unavailable', async () => {
    await open('editor', 0, { adminArchivePattern: () => failure('unavailable', 503) });
    menuItem('Archive')?.click();
    await settle();
    button('Archive pattern')?.click();
    await flushPromises();
    await settle();
    expect(dialog()?.querySelector('[role="alert"]')?.textContent).toBe(
      'The service is temporarily unavailable.',
    );
    expect(useToast().toasts.value).toHaveLength(0);
  });

  it('restores an archived pattern as a draft through the unpublish operation', async () => {
    let restored: string | undefined;
    await open('editor', 1, {
      adminUnpublishPattern: (request) => {
        restored = request.params.id;
        return ok({ ...row(2, 'draft') });
      },
    });
    // An archived pattern offers restore, not archive or unpublish.
    const items = [...document.body.querySelectorAll('[role="menuitem"]')].map((i) =>
      i.textContent.trim(),
    );
    expect(items).toEqual(['Restore as draft']);
    menuItem('Restore as draft')?.click();
    await settle();
    expect(dialog()?.textContent).toContain('stays hidden from readers until you publish it');
    button('Restore as draft')?.click();
    await flushPromises();
    await settle();
    expect(restored).toBe('0198f0a0-0000-7000-8000-000000000002');
    expect(useToast().toasts.value.map((t) => t.message)).toContain('Pattern restored as a draft');
  });

  it('offers "Archive instead" in the delete dialog and swaps to the archive confirmation', async () => {
    const ctx = await mountPage('owner', { adminListPatterns: mixed });
    await ctx.wrapper.find('.rowmenu button').trigger('click');
    menuItem('Delete')?.click();
    await settle();
    expect(dialog()?.textContent).toContain('Delete this pattern?');
    button('Archive instead')?.click();
    await settle();
    expect(dialog()?.textContent).toContain('Archive this pattern?');
    expect(ctx.h.calls.some((c) => c.operationId === 'adminDeletePattern')).toBe(false);
  });

  it('shows the Archived tab and loads archived patterns from the server', async () => {
    const { h, wrapper } = await mountPage('owner');
    const tab = wrapper.findAll('.adm-tab').find((b) => b.text().startsWith('Archived'));
    await tab?.trigger('click');
    await flushPromises();
    await settle();
    expect(listCalls(h.calls).at(-1)).toMatchObject({ status: 'archived', page: 1 });
  });

  it('hides archive and restore from analysts', async () => {
    const { wrapper } = await mountPage('analyst', { adminListPatterns: mixed });
    expect(wrapper.find('.rowmenu').exists()).toBe(false);
  });
});

describe('cover licence on rows (MediaRef.licenseStatus)', () => {
  const withCover =
    (licenseStatus?: 'confirmed' | 'blocked'): Handler =>
    (request) => {
      const query = request.query as { pageSize: number };
      const cover = {
        id: '0198f0a0-0000-7000-8000-00000000e001',
        width: 960,
        height: 1200,
        variants: [{ width: 960, url: 'https://cdn.example.test/a.webp' }],
        placeholder: null,
        altText: {},
        ...(licenseStatus ? { licenseStatus } : {}),
      };
      const items = query.pageSize === 1 ? [] : [{ ...row(1), cover }];
      return ok({ items, page: 1, pageSize: query.pageSize, total: items.length, hasMore: false });
    };

  it('warns that the licence is unknown when the server does not report it', async () => {
    const { wrapper } = await mountPage('owner', { adminListPatterns: withCover() });
    expect(wrapper.find('[aria-label="Cover photo licence is unknown"]').exists()).toBe(true);
  });

  it('warns when the licence is not confirmed', async () => {
    const { wrapper } = await mountPage('owner', { adminListPatterns: withCover('blocked') });
    expect(wrapper.find('[aria-label="Cover photo licence is not confirmed"]').exists()).toBe(true);
  });

  it('shows no warning for a confirmed cover', async () => {
    const { wrapper } = await mountPage('owner', { adminListPatterns: withCover('confirmed') });
    expect(wrapper.find('.pcell__warn').exists()).toBe(false);
  });
});
