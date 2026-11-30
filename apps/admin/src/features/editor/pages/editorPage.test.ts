import { afterEach, describe, expect, it } from 'vitest';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query';
import { createMemoryHistory, createRouter, RouterView } from 'vue-router';
import { createAppI18n } from '@amigurumi/localization';
import { provideApiClient } from '@amigurumi/api-client';
import type { AdminUser } from '@amigurumi/contracts';
import { useAdminSessionStore } from '../../../stores/session.ts';
import { EditorContent } from '@tiptap/vue-3';
import { apiError, applyUpdate, createFakeApi, ok } from '../testing/fakeTransport.ts';
import { CATEGORY_ID, PATTERN_ID, samplePattern } from '../testing/fixtures.ts';
import { settle } from '../testing/testEditor.ts';
import EditorPage from './EditorPage.vue';

const wrappers: VueWrapper[] = [];
afterEach(() => {
  wrappers.splice(0).forEach((w) => {
    w.unmount();
  });
  document.body.innerHTML = '';
});

const editor: AdminUser = {
  id: '0197a1f0-0000-7000-8000-000000000d01',
  email: 'editor@example.test',
  displayName: 'Dina Editor',
  role: 'editor',
  status: 'active',
  lastLoginAt: null,
  createdAt: '2026-11-30T10:00:00.000Z',
};

const category = {
  id: CATEGORY_ID,
  slug: 'animals',
  name: { ar: 'حيوانات', en: 'Animals' },
  description: null,
  coverMediaId: null,
  sortOrder: 1,
  patternCount: 3,
};

async function mountApp(
  api: ReturnType<typeof createFakeApi>,
  start: string,
  role: AdminUser['role'] = 'editor',
) {
  const pinia = createPinia();
  setActivePinia(pinia);
  useAdminSessionStore().setAdmin({ ...editor, role });
  const Stub = { render: () => null };
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/patterns', component: Stub },
      { path: '/patterns/new', component: EditorPage },
      { path: '/patterns/:id/edit', component: EditorPage },
    ],
  });
  await router.push(start);
  const wrapper = mount(RouterView, {
    attachTo: document.body,
    global: {
      plugins: [
        pinia,
        createAppI18n('en'),
        [VueQueryPlugin, { queryClient: new QueryClient() }],
        router,
        {
          install: (app) => {
            provideApiClient(app, api.client);
          },
        },
      ],
      stubs: { teleport: true },
    },
  });
  wrappers.push(wrapper);
  await flushPromises();
  return { wrapper, router };
}

function baseRoutes(extra: Parameters<typeof createFakeApi>[0] = {}) {
  return {
    listCategories: () => ok({ items: [category] }),
    listTags: () => ok({ items: [] }),
    adminListMedia: () => ok({ items: [], page: 1, pageSize: 100, total: 0, hasMore: false }),
    ...extra,
  };
}

describe('creating a pattern', () => {
  it('switches the URL to /patterns/:id/edit without reloading and keeps what was typed', async () => {
    const created = samplePattern({ title: 'Badr and Anis', status: 'draft' });
    const api = createFakeApi(baseRoutes({ adminCreatePattern: () => ok(created, 201) }));
    const { wrapper, router } = await mountApp(api, '/patterns/new');

    await wrapper.get('.ed-title__input').setValue('Badr and Anis');
    await wrapper.get('.ed-side select').setValue(CATEGORY_ID);
    const editor = wrapper.findComponent(EditorContent).props('editor');
    editor.commands.insertContent('R1: 6 sc in a magic ring');
    await settle();
    await flushPromises();

    const save = wrapper.findAll('.ed-header button').find((b) => b.text().includes('Save draft'));
    await save?.trigger('click');
    await flushPromises();

    expect(api.calls('adminCreatePattern')).toHaveLength(1);
    const body = api.calls('adminCreatePattern')[0]?.body as { article: { revision: number } };
    expect(body.article.revision).toBe(1);
    // The route moved to the edit URL...
    expect(router.currentRoute.value.path).toBe(`/patterns/${PATTERN_ID}/edit`);
    // ...without loading the pattern again and without losing the editor state.
    expect(api.calls('adminGetPattern')).toHaveLength(0);
    expect(wrapper.findComponent(EditorContent).props('editor')).toBe(editor);
    expect((wrapper.get('.ed-title__input').element as HTMLInputElement).value).toBe(
      'Badr and Anis',
    );
    expect(editor.getText()).toContain('R1: 6 sc in a magic ring');
    // Saved: the leave guard has nothing to protect any more.
    expect(wrapper.find('[role="alertdialog"]').exists()).toBe(false);
    expect(wrapper.get('.ed-header').text()).toContain('Saved');
  });

  it('keeps the editor and the URL when creating fails, shows the banner, and Retry creates it', async () => {
    const created = samplePattern({ title: 'Badr and Anis' });
    let attempts = 0;
    const api = createFakeApi(
      baseRoutes({
        adminCreatePattern: () => {
          attempts += 1;
          return attempts === 1 ? apiError('internal_error') : ok(created, 201);
        },
      }),
    );
    const { wrapper, router } = await mountApp(api, '/patterns/new');
    await wrapper.get('.ed-title__input').setValue('Badr and Anis');
    await wrapper.get('.ed-side select').setValue(CATEGORY_ID);
    wrapper.findComponent(EditorContent).props('editor').commands.insertContent('Hello');
    await settle();
    await flushPromises();

    const save = () => wrapper.findAll('.ed-header button').find((b) => b.text().includes('Save'));
    await save()?.trigger('click');
    await flushPromises();

    expect(router.currentRoute.value.path).toBe('/patterns/new');
    const banner = wrapper.get('[data-banner="save-failed"]');
    expect(banner.text()).toContain('Something went wrong on our side.');

    await banner
      .findAll('button')
      .find((b) => b.text() === 'Try again')
      ?.trigger('click');
    await flushPromises();
    expect(api.calls('adminCreatePattern')).toHaveLength(2);
    expect(router.currentRoute.value.path).toBe(`/patterns/${PATTERN_ID}/edit`);
    expect(wrapper.find('[data-banner="save-failed"]').exists()).toBe(false);
  });
});

describe('opening a pattern', () => {
  it('shows a translated error with Retry when loading fails, never an empty editor', async () => {
    let attempts = 0;
    const api = createFakeApi(
      baseRoutes({
        adminGetPattern: () => {
          attempts += 1;
          return attempts === 1 ? apiError('internal_error') : ok(samplePattern());
        },
      }),
    );
    const { wrapper } = await mountApp(api, `/patterns/${PATTERN_ID}/edit`);
    expect(wrapper.text()).toContain('Something went wrong on our side.');
    expect(wrapper.find('.ed-title__input').exists()).toBe(false);

    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Try again')
      ?.trigger('click');
    await flushPromises();
    expect(wrapper.find('.ed-title__input').exists()).toBe(true);
  });

  it('opens an archived pattern read-only, with Restore, and edits again after restoring', async () => {
    const archived = samplePattern({ status: 'archived' });
    const api = createFakeApi(
      baseRoutes({
        adminGetPattern: () => ok(archived),
        adminUnpublishPattern: () => ok({ ...archived, status: 'draft' }),
        adminUpdatePattern: (r) => ok(applyUpdate({ ...archived, status: 'draft' }, r.body)),
      }),
    );
    const { wrapper } = await mountApp(api, `/patterns/${PATTERN_ID}/edit`);

    expect(wrapper.find('[data-banner="archived"]').exists()).toBe(true);
    expect(wrapper.findComponent(EditorContent).props('editor').isEditable).toBe(false);
    expect(wrapper.find('[role="toolbar"]').exists()).toBe(false);
    expect(wrapper.get('.ed-title__input').attributes('readonly')).toBeDefined();
    expect(wrapper.get('.ed-header').text()).toContain('Archived');

    // Restore asks first and says what happens.
    await wrapper.get('[data-banner="archived"] button').trigger('click');
    const dialog = wrapper.get('[role="alertdialog"]');
    expect(dialog.text()).toContain('stays hidden from readers');
    expect(api.calls('adminUnpublishPattern')).toHaveLength(0);
    await dialog
      .findAll('button')
      .find((b) => b.text() === 'Restore to draft')
      ?.trigger('click');
    await flushPromises();

    expect(api.calls('adminUnpublishPattern')).toHaveLength(1);
    expect(wrapper.find('[data-banner="archived"]').exists()).toBe(false);
    expect(wrapper.findComponent(EditorContent).props('editor').isEditable).toBe(true);
    expect(wrapper.find('[role="toolbar"]').exists()).toBe(true);
  });

  it('archives from the header menu after a confirmation and becomes read-only', async () => {
    const pattern = samplePattern({ status: 'published' });
    const api = createFakeApi(
      baseRoutes({
        adminGetPattern: () => ok(pattern),
        adminArchivePattern: () => ok({ ...pattern, status: 'archived' }),
      }),
    );
    const { wrapper } = await mountApp(api, `/patterns/${PATTERN_ID}/edit`);
    expect(wrapper.find('[data-banner="archived"]').exists()).toBe(false);

    await wrapper.get('button[aria-label="More actions"]').trigger('click');
    const item = wrapper.findAll('[role="menuitem"]').find((i) => i.text().includes('Archive'));
    await item?.trigger('click');
    const dialog = wrapper.get('[role="alertdialog"]');
    expect(dialog.text()).toContain('disappears from the app');
    expect(api.calls('adminArchivePattern')).toHaveLength(0);

    await dialog
      .findAll('button')
      .find((b) => b.text() === 'Archive')
      ?.trigger('click');
    await flushPromises();
    expect(api.calls('adminArchivePattern')).toHaveLength(1);
    expect(wrapper.find('[data-banner="archived"]').exists()).toBe(true);
    expect(wrapper.findComponent(EditorContent).props('editor').isEditable).toBe(false);
  });

  it('shows an archive failure and leaves the pattern as it was', async () => {
    const pattern = samplePattern({ status: 'published' });
    const api = createFakeApi(
      baseRoutes({
        adminGetPattern: () => ok(pattern),
        adminArchivePattern: () => apiError('internal_error'),
      }),
    );
    const { wrapper } = await mountApp(api, `/patterns/${PATTERN_ID}/edit`);
    await wrapper.get('button[aria-label="More actions"]').trigger('click');
    await wrapper
      .findAll('[role="menuitem"]')
      .find((i) => i.text().includes('Archive'))
      ?.trigger('click');
    await wrapper
      .get('[role="alertdialog"]')
      .findAll('button')
      .find((b) => b.text() === 'Archive')
      ?.trigger('click');
    await flushPromises();

    expect(wrapper.find('[data-banner="archived"]').exists()).toBe(false);
    expect(wrapper.get('.ed-toasts').text()).toContain('Something went wrong on our side.');
  });
});
