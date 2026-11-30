import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPinia } from 'pinia';
import { extractToc, article, heading, paragraph } from '@amigurumi/article-schema';
import { StickyNoteSchema } from '@amigurumi/contracts';
import { DEFAULT_READING_SETTINGS } from '@amigurumi/design-tokens';
import { createAppI18n } from '@amigurumi/localization';
import { NOTE_MAX } from '../lib/limits.ts';
import { scrollBehavior } from '../lib/reading.ts';
import { scrollToBlock } from '../lib/position.ts';
import AppearancePanel from './AppearancePanel.vue';
import NoteCard from './NoteCard.vue';
import NoteForm from './NoteForm.vue';
import SelectionToolbar from './SelectionToolbar.vue';
import ReaderStatusBars from './ReaderStatusBars.vue';
import TocList from './TocList.vue';

const i18n = createAppI18n('en');
const global = { plugins: [i18n, createPinia()] };

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('selection toolbar and protected patterns', () => {
  const base = {
    rect: { top: 400, bottom: 424, left: 100, right: 220 },
    color: 'yellow' as const,
    mode: 'new' as const,
    protectedPattern: false,
    signedIn: true,
    rtl: false,
    viewport: { width: 390, height: 844 },
  };
  const button = (wrapper: ReturnType<typeof mount>, label: string) =>
    wrapper.findAll('button.ag-seltool__act').find((b) => b.text().includes(label));

  it('lets a reader copy, highlight and add a note on an ordinary pattern', async () => {
    const wrapper = mount(SelectionToolbar, { props: base, global });
    expect(button(wrapper, 'Copy')?.attributes('disabled')).toBeUndefined();
    await button(wrapper, 'Copy')?.trigger('click');
    await button(wrapper, 'Highlight')?.trigger('click');
    await button(wrapper, 'Add note')?.trigger('click');
    expect(wrapper.emitted('copy')).toHaveLength(1);
    expect(wrapper.emitted('highlight')).toHaveLength(1);
    expect(wrapper.emitted('note')).toHaveLength(1);
    expect(wrapper.text()).not.toContain('Copy and sharing are off');
  });

  it('disables copy for a protected pattern, says so, and still allows highlight and note', async () => {
    const wrapper = mount(SelectionToolbar, { props: { ...base, protectedPattern: true }, global });
    const copy = button(wrapper, 'Copy');
    expect(copy?.attributes('disabled')).toBeDefined();
    await copy?.trigger('click');
    expect(wrapper.emitted('copy')).toBeUndefined();
    expect(wrapper.text()).toContain('Copy and sharing are off for this pattern');
    expect(button(wrapper, 'Highlight')?.attributes('disabled')).toBeUndefined();
    expect(button(wrapper, 'Add note')?.attributes('disabled')).toBeUndefined();
  });

  it('asks guests to sign in instead of saving', () => {
    const wrapper = mount(SelectionToolbar, { props: { ...base, signedIn: false }, global });
    expect(button(wrapper, 'Highlight')?.attributes('disabled')).toBeDefined();
    expect(button(wrapper, 'Add note')?.attributes('disabled')).toBeDefined();
    expect(wrapper.text()).toContain('Sign in to save highlights and notes.');
  });

  it('changes colour and keeps the toolbar on screen near the edges', async () => {
    const wrapper = mount(SelectionToolbar, {
      props: { ...base, rect: { top: 20, bottom: 40, left: 360, right: 388 } },
      global,
    });
    await wrapper.findAll('[role=radio]')[3]?.trigger('click');
    expect(wrapper.emitted('update:color')?.[0]).toEqual(['blue']);
    const el = wrapper.get('[role=toolbar]').element as HTMLElement;
    const start = parseFloat(el.style.insetInlineStart);
    const width = parseFloat(el.style.inlineSize);
    expect(start).toBeGreaterThanOrEqual(12);
    expect(start + width).toBeLessThanOrEqual(390 - 12 + 0.5);
    // not enough room above the selection: it opens below it
    expect(parseFloat(el.style.insetBlockStart)).toBeGreaterThan(40);
  });

  it('positions from the inline-start edge in right-to-left', () => {
    const wrapper = mount(SelectionToolbar, {
      props: { ...base, rtl: true, rect: { top: 400, bottom: 424, left: 180, right: 220 } },
      global,
    });
    const el = wrapper.get('[role=toolbar]').element as HTMLElement;
    const width = parseFloat(el.style.inlineSize);
    const start = parseFloat(el.style.insetInlineStart);
    // centred on x = 200: physical left edge 200 - width/2, so the distance from the right edge is 390 - (left + width)
    expect(start).toBeCloseTo(390 - (200 - width / 2 + width), 0);
  });

  it('is hidden without a selection', () => {
    expect(
      mount(SelectionToolbar, { props: { ...base, rect: null }, global })
        .find('[role=toolbar]')
        .exists(),
    ).toBe(false);
  });
});

describe('note form', () => {
  const props = {
    quote: 'inc in every stitch',
    initialBody: '',
    initialColor: 'pink' as const,
    locale: 'en' as const,
  };

  it('uses the contract limit', () => {
    expect(NOTE_MAX).toBe(StickyNoteSchema.shape.body.maxLength);
  });

  it('shows the live counter and saves a trimmed note with its colour', async () => {
    const wrapper = mount(NoteForm, { props, global });
    await wrapper.get('textarea').setValue('  Use a marker  ');
    expect(wrapper.text()).toContain('16 / 2,000');
    await wrapper.findAll('[role=radio]')[2]?.trigger('click');
    await wrapper.get('form').trigger('submit');
    expect(wrapper.emitted('save')?.[0]).toEqual([{ body: 'Use a marker', color: 'green' }]);
  });

  it('refuses an empty note and a note over the limit', async () => {
    const wrapper = mount(NoteForm, { props, global });
    await wrapper.get('form').trigger('submit');
    expect(wrapper.emitted('save')).toBeUndefined();
    expect(wrapper.get('[role=alert]').text()).toContain('Write something');

    await wrapper.get('textarea').setValue('x'.repeat(NOTE_MAX + 1));
    expect(wrapper.get('button[type=submit]').attributes('disabled')).toBeDefined();
    expect(wrapper.text()).toContain('up to 2,000 characters');
    await wrapper.get('form').trigger('submit');
    expect(wrapper.emitted('save')).toBeUndefined();

    await wrapper.get('textarea').setValue('x'.repeat(NOTE_MAX));
    expect(wrapper.get('button[type=submit]').attributes('disabled')).toBeUndefined();
  });

  it('counts in Arabic-Indic digits in the Arabic interface', () => {
    const wrapper = mount(NoteForm, {
      props: { ...props, locale: 'ar' as const, initialBody: 'abc' },
      global: { plugins: [createAppI18n('ar'), createPinia()] },
    });
    expect(wrapper.text()).toContain('٣ / ٢٬٠٠٠');
  });

  it('prefills when editing', () => {
    const wrapper = mount(NoteForm, { props: { ...props, initialBody: 'Existing' }, global });
    expect((wrapper.get('textarea').element as HTMLTextAreaElement).value).toBe('Existing');
  });
});

describe('table of contents', () => {
  const doc = article([
    heading('materials', 2, 'Materials'),
    paragraph('p1', 'Cotton yarn'),
    heading('head', 2, 'Head'),
    heading('ears', 3, 'Ears'),
    heading('body', 2, 'Body'),
  ]);
  const entries = extractToc(doc);

  it('lists headings, marks the current section and the ones already read', () => {
    const wrapper = mount(TocList, {
      props: { entries, currentId: entries[2]?.id ?? null, locale: 'en' },
      global,
    });
    const rows = wrapper.findAll('.ag-toc__row');
    expect(rows).toHaveLength(4);
    expect(rows[2]?.attributes('aria-current')).toBe('location');
    expect(rows[2]?.text()).toContain('You are here');
    expect(rows[0]?.find('.ag-toc__done').exists()).toBe(true);
    expect(rows[3]?.find('.ag-toc__done').exists()).toBe(false);
    expect(rows[2]?.classes()).toContain('is-sub');
  });

  it('jumps to the heading that was chosen', async () => {
    const wrapper = mount(TocList, { props: { entries, currentId: null, locale: 'en' }, global });
    await wrapper.findAll('.ag-toc__row')[1]?.trigger('click');
    expect(wrapper.emitted('select')?.[0]).toEqual([entries[1]?.id]);
  });

  it('keeps section numbers while a search filters the list', () => {
    const wrapper = mount(TocList, {
      props: { entries: entries.slice(2, 3), all: entries, currentId: null, locale: 'en' },
      global,
    });
    expect(wrapper.get('.ag-toc__num').text()).toBe('3');
  });

  it('scrolls smoothly, or instantly when the system asks for reduced motion', () => {
    const scroller = document.createElement('div');
    const root = document.createElement('div');
    const target = document.createElement('h2');
    target.dataset.blockId = entries[1]?.id ?? '';
    root.append(target);
    scroller.append(root);
    scroller.getBoundingClientRect = () => ({ top: 0 }) as DOMRect;
    target.getBoundingClientRect = () => ({ top: 500 }) as DOMRect;
    const scrollTo = vi.fn();
    scroller.scrollTo = scrollTo;

    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    expect(scrollBehavior()).toBe('smooth');
    expect(scrollToBlock(root, scroller, entries[1]?.id ?? '', { smooth: true })).toBe(true);
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 484, behavior: 'smooth' });

    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    expect(scrollBehavior()).toBe('auto');
    scrollToBlock(root, scroller, entries[1]?.id ?? '', { smooth: true });
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 484, behavior: 'auto' });

    expect(scrollToBlock(root, scroller, 'b_missing001', { smooth: true })).toBe(false);
  });
});

describe('appearance panel', () => {
  const props = {
    settings: { ...DEFAULT_READING_SETTINGS, fontSize: 20 },
    patternLocale: 'en' as const,
    uiLocale: 'en' as const,
  };

  it('previews the chosen size and reports changes', async () => {
    const wrapper = mount(AppearancePanel, { props, global });
    const preview = wrapper.get('[data-testid=appearance-preview]');
    expect((preview.element as HTMLElement).style.getPropertyValue('--ag-reading-size')).toBe(
      '20px',
    );

    await wrapper.get('input[type=range]').setValue('24');
    await wrapper.findAll('[role=radiogroup]')[0]?.findAll('[role=radio]')[2]?.trigger('click');
    await wrapper.findAll('[role=radiogroup]')[1]?.findAll('[role=radio]')[3]?.trigger('click');
    expect(wrapper.emitted('change')).toEqual([
      [{ fontSize: 24 }],
      [{ lineSpacing: 'relaxed' }],
      [{ theme: 'sepia' }],
    ]);
  });

  it('limits the slider to 15 to 26 and offers four themes', () => {
    const wrapper = mount(AppearancePanel, { props, global });
    const range = wrapper.get('input[type=range]');
    expect(range.attributes('min')).toBe('15');
    expect(range.attributes('max')).toBe('26');
    expect(wrapper.findAll('.ag-appear__theme-name').map((t) => t.text())).toEqual([
      'Automatic',
      'Light',
      'Dark',
      'Sepia',
    ]);
  });

  it('previews Arabic patterns 1.5px smaller', () => {
    const wrapper = mount(AppearancePanel, {
      props: { ...props, patternLocale: 'ar' as const },
      global,
    });
    const preview = wrapper.get('[data-testid=appearance-preview]').element as HTMLElement;
    expect(preview.style.getPropertyValue('--ag-reading-size')).toBe('18.5px');
    expect(preview.getAttribute('dir')).toBe('rtl');
  });
});

describe('note card', () => {
  const props = {
    kind: 'note' as const,
    color: 'yellow' as const,
    quote: 'R9: 10 sc, 3 inc',
    body: 'Use a marker',
    dateLabel: 'Today, 9:40 AM',
    quoteLocale: 'en' as const,
  };

  it('jumps back to the original place and offers edit and delete', async () => {
    const wrapper = mount(NoteCard, { props: { ...props, status: 'exact' as const }, global });
    await wrapper.get('.ag-note__go').trigger('click');
    await wrapper.get('button[aria-label="Edit note"]').trigger('click');
    await wrapper.get('button[aria-label="Delete note"]').trigger('click');
    expect(wrapper.emitted('jump')).toHaveLength(1);
    expect(wrapper.emitted('edit')).toHaveLength(1);
    expect(wrapper.emitted('delete')).toHaveLength(1);
  });

  it('shows an orphaned note with its quote and a "location changed" label, and no jump', () => {
    const wrapper = mount(NoteCard, { props: { ...props, status: 'orphaned' as const }, global });
    expect(wrapper.text()).toContain('R9: 10 sc, 3 inc');
    expect(wrapper.text()).toContain('Location changed');
    expect(wrapper.find('.ag-note__go').exists()).toBe(false);
    expect(wrapper.find('button[aria-label="Delete note"]').exists()).toBe(true);
  });
});

describe('re-attach and sync status', () => {
  const orphan = {
    kind: 'note' as const,
    color: 'yellow' as const,
    quote: 'text that was deleted',
    body: 'Use a marker',
    dateLabel: 'Today',
    quoteLocale: 'en' as const,
    status: 'orphaned' as const,
  };

  it('offers Re-attach on an orphaned note (and still allows delete)', async () => {
    const wrapper = mount(NoteCard, { props: { ...orphan, canReattach: true }, global });
    const button = wrapper.findAll('.ag-note__go').find((b) => b.text().includes('Re-attach'));
    expect(button).toBeDefined();
    await button?.trigger('click');
    expect(wrapper.emitted('reattach')).toHaveLength(1);
    expect(wrapper.find('button[aria-label="Delete note"]').exists()).toBe(true);
    expect(wrapper.text()).toContain('Location changed');
  });

  it('hides Re-attach when the pattern cannot be opened, and shows unavailable notes without a jump', () => {
    expect(
      mount(NoteCard, { props: { ...orphan, canReattach: false }, global }).text(),
    ).not.toContain('Re-attach');
    const unavailable = mount(NoteCard, {
      props: { ...orphan, status: 'unavailable' as const },
      global,
    });
    expect(unavailable.find('.ag-note__go').exists()).toBe(false);
    expect(unavailable.text()).toContain('text that was deleted');
    expect(unavailable.find('button[aria-label="Delete note"]').exists()).toBe(true);
  });

  it('the selection toolbar attaches the selected text in re-attach mode (and nothing else)', async () => {
    const wrapper = mount(SelectionToolbar, {
      props: {
        rect: { top: 400, bottom: 424, left: 100, right: 220 },
        color: 'yellow' as const,
        mode: 'reattach' as const,
        protectedPattern: false,
        signedIn: true,
        rtl: false,
        viewport: { width: 390, height: 844 },
      },
      global,
    });
    const labels = wrapper.findAll('button.ag-seltool__act').map((b) => b.text());
    expect(labels).toEqual(['Attach here', 'Done']);
    await wrapper.findAll('button.ag-seltool__act')[0]?.trigger('click');
    expect(wrapper.emitted('attach')).toHaveLength(1);
  });

  it('shows unsaved changes with a retry, the re-attach hint, and a position that could not be loaded', async () => {
    const wrapper = mount(ReaderStatusBars, {
      props: {
        unsaved: 2,
        retrying: false,
        progressLoadFailed: true,
        reattach: { kind: 'note' as const },
        locale: 'en' as const,
      },
      global,
    });
    expect(wrapper.text()).toContain('2 changes not saved yet');
    expect(wrapper.text()).toContain('Select the new text for this note');
    expect(wrapper.text()).toContain('could not load your saved place');
    const retry = wrapper.findAll('button').find((b) => b.text() === 'Retry now');
    await retry?.trigger('click');
    expect(wrapper.emitted('retry')).toHaveLength(1);
    await wrapper.setProps({ unsaved: 0, progressLoadFailed: false, reattach: null });
    expect(wrapper.find('.ag-status__bar').exists()).toBe(false);
  });
});
