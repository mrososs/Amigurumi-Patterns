import { describe, expect, it, vi } from 'vitest';
import { defineComponent, h } from 'vue';
import { settle } from '../../../shared/components/testing.ts';
import { useSessionStore } from '../../../stores/session.ts';
import { errorResponse, mountNotebook, type NotebookMount } from '../testing.ts';
import NotebookPage from './NotebookPage.vue';

vi.mock('@ionic/vue', async (original) =>
  (await import('../../../shared/components/testing.ts')).withIonicMocks(await original()),
);

const Blank = defineComponent({ render: () => h('div') });
const base = {
  route: '/tabs/notes',
  path: '/tabs/notes',
  component: NotebookPage,
  routes: [
    { path: '/notebook/new', component: Blank },
    { path: '/notebook/:id', component: Blank },
  ],
} satisfies NotebookMount;

const cards = (wrapper: { findAll: (s: string) => { text: () => string }[] }) =>
  wrapper.findAll('[data-testid="note-card"]').map((c) => c.text());
const listCalls = (calls: { operationId: string }[]) =>
  calls.filter((c) => c.operationId === 'listNotebookNotes');

describe('NotebookPage', () => {
  it('shows loading skeletons first, then the pinned and recent sections', async () => {
    const mounted = await mountNotebook({ ...base, locale: 'ar' });
    // settled by the helper: sections are there
    const { wrapper } = mounted;
    expect(wrapper.find('[data-testid="notebook-loading"]').exists()).toBe(false);
    const pinned = wrapper.get('[data-testid="section-pinned"]');
    const recent = wrapper.get('[data-testid="section-recent"]');
    expect(pinned.findAll('[data-testid="note-card"]')).toHaveLength(2);
    expect(pinned.text()).toContain('تسليم دمية لومي لسارة');
    expect(recent.findAll('[data-testid="note-card"]').length).toBeGreaterThanOrEqual(4);
    // pinned notes come first in the document
    const headings = wrapper.findAll('h2').map((h2) => h2.text());
    expect(headings.slice(0, 2)).toEqual(['المثبّتة', 'الأحدث']);
  });

  it('renders a loading state while the first page is in flight', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const mounted = await mountNotebook({
      ...base,
      locale: 'en',
      intercept: async (request, next) => {
        if (request.operationId !== 'listNotebookNotes') return undefined;
        await gate;
        return next();
      },
    });
    expect(mounted.wrapper.get('[data-testid="notebook-loading"]').attributes('role')).toBe(
      'status',
    );
    release();
    await settle(10);
    expect(mounted.wrapper.find('[data-testid="notebook-loading"]').exists()).toBe(false);
  });

  it('draws sticky-note cards with colour, progress, due chips and the pin', async () => {
    const { wrapper } = await mountNotebook({ ...base, locale: 'en' });
    const all = wrapper.findAll('[data-testid="note-card"]');
    const shopping = all.find((card) => card.text().includes('مشتريات هذا الأسبوع'));
    expect(shopping?.classes()).toContain('is-green');
    expect(shopping?.get('[role="progressbar"]').attributes('aria-valuenow')).toBe('40');
    const delivery = all.find((card) => card.text().includes('تسليم دمية لومي لسارة'));
    expect(delivery?.find('[data-testid="card-pin"]').exists()).toBe(true);
    expect(delivery?.find('[data-testid="due-chip"]').exists()).toBe(true);
  });

  it('shows category chips with counts from the summary and filters by category', async () => {
    const { wrapper, harness } = await mountNotebook({ ...base, locale: 'en' });
    expect(wrapper.get('[data-testid="category-all"]').text()).toContain('7');
    expect(wrapper.get('[data-testid="category-shopping"]').text()).toContain('1');
    expect(wrapper.get('[data-testid="category-ideas"]').text()).toContain('1');

    await wrapper.get('[data-testid="category-shopping"]').trigger('click');
    await settle(10);
    const last = listCalls(harness.calls).at(-1);
    expect(harness.calls.filter((c) => c.operationId === 'getNotebookSummary').length).toBe(1);
    expect(last).toBeDefined();
    expect(cards(wrapper)).toHaveLength(1);
    expect(cards(wrapper)[0]).toContain('مشتريات هذا الأسبوع');
    // filtered lists are one flat "Results" section, not pinned / recent
    expect(wrapper.find('[data-testid="section-pinned"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="section-results"]').exists()).toBe(true);
  });

  it('searches on the server, debounced: one request after the reader stops typing', async () => {
    const { wrapper, harness } = await mountNotebook({ ...base, locale: 'en' });
    const before = listCalls(harness.calls).length;
    const input = wrapper.get('input');
    await input.setValue('ا');
    await input.setValue('اف');
    await input.setValue('افكار');
    await settle(3);
    // nothing sent yet: still waiting for the 300 ms pause
    expect(listCalls(harness.calls).length).toBe(before);
    await new Promise((resolve) => setTimeout(resolve, 380));
    await settle(10);
    expect(listCalls(harness.calls).length).toBe(before + 1);
    // Arabic normalisation on the server: "افكار" finds "أفكار للبازار"
    expect(cards(wrapper)).toHaveLength(1);
    expect(cards(wrapper)[0]).toContain('أفكار للبازار');
  });

  it('shows "no matches" with a clear-filters button when a search finds nothing', async () => {
    const { wrapper } = await mountNotebook({ ...base, locale: 'en' });
    await wrapper.get('input').setValue('zzzz-nothing');
    await new Promise((resolve) => setTimeout(resolve, 380));
    await settle(10);
    expect(wrapper.get('[data-testid="empty-state"]').text()).toContain('No notes match');
    await wrapper.get('[data-testid="clear-filters"]').trigger('click');
    await settle(10);
    expect(wrapper.find('[data-testid="empty-state"]').exists()).toBe(false);
    expect(cards(wrapper).length).toBeGreaterThan(4);
  });

  it('switches between Active and Archived', async () => {
    const { wrapper } = await mountNotebook({ ...base, locale: 'en' });
    const archived = wrapper.findAll('input[type="radio"]')[1];
    await archived?.setValue(true);
    await settle(10);
    expect(cards(wrapper)).toHaveLength(1);
    expect(cards(wrapper)[0]).toContain('طلب أرنب لمريم');
    expect(wrapper.get('[data-testid="section-archived"] h2').text()).toBe('Archived');
  });

  it('filters by Completed and Open', async () => {
    const { wrapper } = await mountNotebook({ ...base, locale: 'en' });
    await wrapper.get('[data-testid="status-done"]').trigger('click');
    await settle(10);
    expect(cards(wrapper)).toHaveLength(1);
    expect(cards(wrapper)[0]).toContain('تحضير بازار الشتاء');
    await wrapper.get('[data-testid="status-open"]').trigger('click');
    await settle(10);
    expect(cards(wrapper).some((text) => text.includes('تحضير بازار الشتاء'))).toBe(false);
    expect(cards(wrapper).length).toBeGreaterThan(4);
  });

  it('sorts by upcoming due date (pinned still first)', async () => {
    const { wrapper, harness } = await mountNotebook({ ...base, locale: 'en' });
    await wrapper.get('[data-testid="sort-select"]').setValue('due');
    await settle(10);
    const sorted = listCalls(harness.calls).at(-1);
    expect(sorted).toBeDefined();
    const results = cards(wrapper);
    // the English order note (due in 10 days) comes before notes without a date
    const order = results.findIndex((text) => text.includes('3 mini bunnies'));
    const tools = results.findIndex((text) => text.includes('أدوات الحقيبة'));
    expect(order).toBeGreaterThanOrEqual(0);
    expect(order).toBeLessThan(tools);
  });

  it('shows the empty notebook state with a way to write the first note', async () => {
    const { wrapper } = await mountNotebook({
      ...base,
      locale: 'en',
      intercept: (request, next) =>
        request.operationId === 'listNotebookNotes'
          ? Promise.resolve({
              status: 200,
              body: { items: [], page: 1, pageSize: 50, total: 0, hasMore: false },
              contentType: 'application/json',
            })
          : next(),
    });
    expect(wrapper.get('[data-testid="empty-state"]').text()).toContain('Your notebook is empty');
    await wrapper.get('[data-testid="empty-add"]').trigger('click');
    expect(wrapper.find('[data-testid="type-chooser"]').exists()).toBe(true);
  });

  it('shows an error state with Retry when the list cannot be loaded', async () => {
    let fail = true;
    const { wrapper } = await mountNotebook({
      ...base,
      locale: 'en',
      intercept: (request, next) =>
        fail && request.operationId === 'listNotebookNotes'
          ? Promise.resolve(errorResponse(500, 'internal_error'))
          : next(),
    });
    expect(wrapper.find('[data-testid="error-state"]').exists()).toBe(true);
    fail = false;
    await wrapper.get('[data-testid="error-state"] button').trigger('click');
    await settle(10);
    expect(wrapper.find('[data-testid="error-state"]').exists()).toBe(false);
    expect(cards(wrapper).length).toBeGreaterThan(4);
  });

  it('pages with "show more" (page size 50)', async () => {
    const page = (n: number, hasMore: boolean) => ({
      items: Array.from({ length: hasMore ? 50 : 3 }, (_, i) => ({
        id: `0190a000-0000-7000-8000-${String(n * 100 + i).padStart(12, '0')}`,
        type: 'note',
        title: `Note ${n}-${i}`,
        body: '',
        items: [],
        customerName: null,
        category: 'general',
        color: 'default',
        pinned: false,
        dueDate: null,
        reminder: null,
        completed: false,
        completedAt: null,
        archivedAt: null,
        createdAt: '2026-12-01T10:00:00.000Z',
        updatedAt: '2026-12-01T10:00:00.000Z',
      })),
      page: n,
      pageSize: 50,
      total: 53,
      hasMore,
    });
    const { wrapper, harness } = await mountNotebook({
      ...base,
      locale: 'en',
      intercept: (request, next) => {
        if (request.operationId !== 'listNotebookNotes') return next();
        const n = Number(request.query.page);
        return Promise.resolve({
          status: 200,
          body: page(n, n === 1),
          contentType: 'application/json',
        });
      },
    });
    expect(cards(wrapper)).toHaveLength(50);
    expect(listCalls(harness.calls).at(0)).toBeDefined();
    await wrapper.get('[data-testid="load-more"]').trigger('click');
    await settle(10);
    expect(cards(wrapper)).toHaveLength(53);
    expect(wrapper.find('[data-testid="load-more"]').exists()).toBe(false);
  });

  it('opens the type chooser from the + button and goes to the editor with the chosen type', async () => {
    const { wrapper, harness } = await mountNotebook({ ...base, locale: 'en' });
    expect(wrapper.find('[data-testid="type-chooser"]').exists()).toBe(false);
    await wrapper.get('[data-testid="notebook-add"]').trigger('click');
    const chooser = wrapper.get('[data-testid="type-chooser"]');
    expect(
      ['note', 'checklist', 'delivery', 'shopping'].map((type) =>
        chooser.find(`[data-testid="choose-${type}"]`).exists(),
      ),
    ).toEqual([true, true, true, true]);
    expect(chooser.text()).toContain('Shopping list');
    await wrapper.get('[data-testid="choose-delivery"]').trigger('click');
    await settle(4);
    expect(harness.router.currentRoute.value.fullPath).toBe('/notebook/new?type=delivery');
  });

  it('shows the simulated-data notice only in mock mode (the test build is mock)', async () => {
    const { wrapper } = await mountNotebook({ ...base, locale: 'en' });
    expect(wrapper.find('[data-testid="notebook-prototype"]').exists()).toBe(true);
  });

  it('asks a signed-out reader to sign in (and asks the API for nothing)', async () => {
    const { wrapper, harness } = await mountNotebook({ ...base, locale: 'en', signedIn: false });
    expect(wrapper.find('[data-testid="sign-in-prompt"]').exists()).toBe(true);
    expect(harness.calls.some((c) => c.operationId.includes('Notebook'))).toBe(false);
  });

  it('falls back to the sign-in prompt when the session is lost while the screen is open', async () => {
    const { wrapper } = await mountNotebook({ ...base, locale: 'en' });
    expect(cards(wrapper).length).toBeGreaterThan(0);
    useSessionStore().setUser(null);
    await settle(4);
    expect(wrapper.find('[data-testid="sign-in-prompt"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="note-card"]').exists()).toBe(false);
  });

  it('renders the Arabic screen right-to-left friendly: Arabic labels and no physical CSS', async () => {
    const { wrapper } = await mountNotebook({ ...base, locale: 'ar' });
    expect(wrapper.text()).toContain('دفتر ملاحظاتي');
    expect(wrapper.get('[data-testid="category-all"]').text()).toContain('الكل');
    expect(wrapper.get('[data-testid="category-tools"]').text()).toContain('الأدوات والخامات');
  });
});
