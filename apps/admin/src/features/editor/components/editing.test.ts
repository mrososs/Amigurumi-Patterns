import { afterEach, describe, expect, it } from 'vitest';
import { defineComponent, h, nextTick } from 'vue';
import { flushPromises, mount } from '@vue/test-utils';
import { createMemoryHistory, createRouter, RouterView } from 'vue-router';
import { Editor } from '@tiptap/vue-3';
import { createArticleExtensions } from '../extensions/createExtensions.ts';
import { useLeaveGuard } from '../composables/useLeaveGuard.ts';
import { usePatternDraft, type PatternDraft } from '../composables/usePatternDraft.ts';
import { createFakeApi } from '../testing/fakeTransport.ts';
import { IMAGE_ID, mediaRef, samplePattern } from '../testing/fixtures.ts';
import { createI18n, mountWithContext } from '../testing/mount.ts';
import { settle } from '../testing/testEditor.ts';
import ArticleBody from './ArticleBody.vue';
import EditorToolbar from './EditorToolbar.vue';
import LinkDialog from './LinkDialog.vue';

const editors: Editor[] = [];
const drafts: PatternDraft[] = [];

function makeEditor(content: string): Editor {
  const editor = new Editor({
    extensions: createArticleExtensions({
      getMedia: (id) => (id === IMAGE_ID ? mediaRef(IMAGE_ID) : undefined),
    }),
    content,
  });
  editors.push(editor);
  return editor;
}

afterEach(() => {
  editors.splice(0).forEach((e) => {
    e.destroy();
  });
  drafts.splice(0).forEach((d) => {
    d.dispose();
  });
  document.body.innerHTML = '';
});

describe('toolbar accessibility', () => {
  function mountToolbar(editor: Editor) {
    return mount(EditorToolbar, {
      props: { editor },
      attachTo: document.body,
      global: { plugins: [createI18n('en')] },
    });
  }

  it('is a labelled toolbar of real buttons with one tab stop', async () => {
    const wrapper = mountToolbar(makeEditor('<p>Hello</p>'));
    await nextTick();
    await nextTick();
    const toolbar = wrapper.get('[role="toolbar"]');
    expect(toolbar.attributes('aria-label')).toBe('Formatting');

    const items = wrapper.findAll('[data-toolbar-item]');
    expect(items.length).toBeGreaterThanOrEqual(10);
    for (const item of items) {
      expect(item.element.tagName).toBe('BUTTON');
      expect(item.attributes('type')).toBe('button');
      expect(item.attributes('aria-label'), item.html()).toBeTruthy();
    }
    expect(items.filter((i) => i.attributes('tabindex') === '0')).toHaveLength(1);
    wrapper.unmount();
  });

  it('moves between controls with the arrow keys, Home and End', async () => {
    const wrapper = mountToolbar(makeEditor('<p>Hello</p>'));
    await nextTick();
    await nextTick();
    const items = wrapper.findAll<HTMLElement>('[data-toolbar-item]:not([disabled])');
    items[0]?.element.focus();
    await items[0]?.trigger('keydown', { key: 'ArrowRight' });
    expect(document.activeElement).toBe(items[1]?.element);
    await items[1]?.trigger('keydown', { key: 'End' });
    expect(document.activeElement).toBe(items[items.length - 1]?.element);
    await items[items.length - 1]?.trigger('keydown', { key: 'Home' });
    expect(document.activeElement).toBe(items[0]?.element);
    await items[0]?.trigger('keydown', { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(items[items.length - 1]?.element);
    wrapper.unmount();
  });

  it('reflects marks in aria-pressed and toggles them', async () => {
    const editor = makeEditor('<p>Hello world</p>');
    const wrapper = mountToolbar(editor);
    editor.commands.selectAll();
    await nextTick();
    const bold = wrapper.get('button[aria-label="Bold"]');
    const stitch = wrapper.get('button[aria-label="Crochet term"]');
    expect(bold.attributes('aria-pressed')).toBe('false');

    await bold.trigger('click');
    await nextTick();
    expect(editor.isActive('bold')).toBe(true);
    expect(bold.attributes('aria-pressed')).toBe('true');

    await stitch.trigger('click');
    await nextTick();
    expect(editor.isActive('stitch')).toBe(true);
    expect(stitch.attributes('aria-pressed')).toBe('true');
    wrapper.unmount();
  });

  it('offers the block menus with menu semantics and keyboard control', async () => {
    const editor = makeEditor('<p>Hello</p>');
    const wrapper = mountToolbar(editor);
    const trigger = wrapper.get('button[aria-label="Block type"]');
    expect(trigger.attributes('aria-haspopup')).toBe('menu');
    expect(trigger.attributes('aria-expanded')).toBe('false');

    await trigger.trigger('click');
    await nextTick();
    expect(trigger.attributes('aria-expanded')).toBe('true');
    const items = wrapper.findAll('[role="menuitem"], [role="menuitemradio"]');
    const labels = items.map((i) => i.text());
    for (const label of ['Paragraph', 'Heading 2', 'Heading 3']) {
      expect(
        labels.some((text) => text.startsWith(label)),
        label,
      ).toBe(true);
    }
    await items.find((i) => i.text().startsWith('Heading 2'))?.trigger('click');
    expect(editor.isActive('heading', { level: 2 })).toBe(true);
    await nextTick();
    expect(wrapper.find('[role="menu"]').exists()).toBe(false);
    wrapper.unmount();
  });

  it('inserts tables and callouts and disables table tools outside a table', async () => {
    const editor = makeEditor('<p>Hello</p>');
    const wrapper = mountToolbar(editor);
    const tableMenu = wrapper.get('button[aria-label="Table"]');
    await tableMenu.trigger('click');
    await nextTick();
    const rowItem = () =>
      wrapper.findAll('[role="menuitem"]').find((i) => i.text() === 'Add row below');
    expect(rowItem()?.attributes('disabled')).toBeDefined();
    await wrapper
      .findAll('[role="menuitem"]')
      .find((i) => i.text() === 'Insert table')
      ?.trigger('click');
    await nextTick();
    expect(editor.isActive('table')).toBe(true);

    await tableMenu.trigger('click');
    await nextTick();
    expect(rowItem()?.attributes('disabled')).toBeUndefined();
    wrapper.unmount();
  });
});

describe('link dialog', () => {
  const global = { plugins: [createI18n('en')], stubs: { teleport: true } };

  it('refuses unsafe addresses and applies safe ones, adding https to bare domains', async () => {
    const wrapper = mount(LinkDialog, { props: { open: true, href: null }, global });
    await nextTick();
    const input = wrapper.get('input');
    await input.setValue('javascript:alert(1)');
    await wrapper.get('form').trigger('submit');
    expect(wrapper.emitted('apply')).toBeUndefined();
    expect(wrapper.get('[role="alert"]').text()).toContain('not allowed');

    await input.setValue('example.com/patterns');
    await wrapper.get('form').trigger('submit');
    expect(wrapper.emitted('apply')?.[0]).toEqual(['https://example.com/patterns']);
  });

  it('offers to remove an existing link', async () => {
    const wrapper = mount(LinkDialog, { props: { open: true, href: 'https://a.example' }, global });
    await nextTick();
    expect((wrapper.get('input').element as HTMLInputElement).value).toBe('https://a.example');
    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Remove link')
      ?.trigger('click');
    expect(wrapper.emitted('remove')).toHaveLength(1);
  });
});

describe('image block in the editor', () => {
  it('shows the picture from the media map, asks for alt text and reports it as required', async () => {
    const draft = usePatternDraft({
      client: createFakeApi().client,
      pattern: samplePattern(),
      autosaveDelay: 0,
      applyRemoteContent: () => undefined,
    });
    drafts.push(draft);
    const editor = makeEditor('<p>Intro</p>');
    const wrapper = mountWithContext(ArticleBody, { editor }, { draft });
    editor.commands.insertImage({ mediaId: IMAGE_ID, alt: 'Finished doll' });
    await settle();
    await flushPromises();

    const figure = wrapper.get('figure.ed-image');
    expect(figure.get('img').attributes('src')).toContain(IMAGE_ID);
    expect(figure.get('img').attributes('alt')).toBe('Finished doll');
    expect(figure.find('[role="alert"]').exists()).toBe(false);

    const altInput = figure.findAll('input')[0];
    await altInput?.setValue('');
    await flushPromises();
    expect(figure.get('[role="alert"]').text()).toContain('Alt text is required');
    expect(altInput?.attributes('aria-invalid')).toBe('true');
    wrapper.unmount();
  });
});

describe('unsaved-changes guard on navigation', () => {
  function mountPage(isDirty: () => boolean) {
    const Page = defineComponent({
      setup() {
        const guard = useLeaveGuard(isDirty);
        return () =>
          h('div', [
            h('span', { class: 'dialog' }, guard.dialogOpen.value ? 'open' : 'closed'),
            h(
              'button',
              {
                class: 'stay',
                onClick: () => {
                  guard.answer(false);
                },
              },
              'stay',
            ),
            h(
              'button',
              {
                class: 'leave',
                onClick: () => {
                  guard.answer(true);
                },
              },
              'leave',
            ),
          ]);
      },
    });
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', component: Page },
        { path: '/other', component: { render: () => h('p', 'other') } },
      ],
    });
    return { router, app: RouterView };
  }

  it('lets a clean editor leave immediately', async () => {
    const { router, app } = mountPage(() => false);
    await router.push('/');
    mount(app, { global: { plugins: [router] } });
    await router.push('/other');
    expect(router.currentRoute.value.path).toBe('/other');
  });

  it('holds the navigation behind a dialog when there are unsaved changes', async () => {
    const { router, app } = mountPage(() => true);
    await router.push('/');
    const wrapper = mount(app, { global: { plugins: [router] }, attachTo: document.body });
    const pending = router.push('/other');
    await flushPromises();
    expect(wrapper.get('.dialog').text()).toBe('open');
    expect(router.currentRoute.value.path).toBe('/');

    await wrapper.get('.stay').trigger('click');
    await pending;
    expect(router.currentRoute.value.path).toBe('/');
    expect(wrapper.get('.dialog').text()).toBe('closed');

    const again = router.push('/other');
    await flushPromises();
    await wrapper.get('.leave').trigger('click');
    await again;
    expect(router.currentRoute.value.path).toBe('/other');
    wrapper.unmount();
  });
});
