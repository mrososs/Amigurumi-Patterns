import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import type { ChecklistItem, NotebookNote } from '@amigurumi/contracts';
import { createAppI18n, type LocaleCode } from '@amigurumi/localization';
import { emptyFields } from '../lib/model.ts';
import ChecklistView from './ChecklistView.vue';
import ConflictDialog from './ConflictDialog.vue';
import DueChip from './DueChip.vue';
import ItemsEditor from './ItemsEditor.vue';
import NoteCard from './NoteCard.vue';
import NotebookDialog from './NotebookDialog.vue';
import NotebookPrototypeNote from './NotebookPrototypeNote.vue';
import SyncBadge from './SyncBadge.vue';

const global = (locale: LocaleCode = 'en') => ({ plugins: [createAppI18n(locale)] });

const item = (n: number, done = false, quantity: string | null = null): ChecklistItem => ({
  id: `0190a000-0000-7000-8000-00000000000${n}`,
  text: `Item ${n}`,
  done,
  quantity,
});

function note(overrides: Partial<NotebookNote> = {}): NotebookNote {
  return {
    id: '0190a000-0000-7000-8000-0000000000aa',
    ...emptyFields('note'),
    title: 'Delivery for Sara',
    completedAt: null,
    archivedAt: null,
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    ...overrides,
  };
}

function card(
  overrides: Partial<NotebookNote> = {},
  locale: LocaleCode = 'en',
  today = '2026-12-01',
) {
  return mount(NoteCard, {
    props: { note: note(overrides), status: 'synced', today, locale },
    global: global(locale),
  });
}

describe('NoteCard', () => {
  it('shows title, preview, category and a sticky-note colour class', () => {
    const wrapper = card({
      body: 'Green dress, gift card.',
      category: 'deliveries',
      color: 'pink',
    });
    expect(wrapper.text()).toContain('Delivery for Sara');
    expect(wrapper.text()).toContain('Green dress, gift card.');
    expect(wrapper.text()).toContain('Deliveries');
    expect(wrapper.classes()).toContain('is-pink');
  });

  it('shows a checklist progress bar with its value and accessible label', () => {
    const wrapper = card({
      type: 'checklist',
      items: [item(1, true), item(2), item(3, true), item(4, true)],
    });
    const bar = wrapper.get('[role="progressbar"]');
    expect(bar.attributes('aria-valuenow')).toBe('75');
    expect(bar.attributes('aria-label')).toBe('3 of 4 items done');
    expect(wrapper.get('[data-testid="card-progress"]').text()).toContain('3 of 4');
  });

  it('draws no progress bar for a plain note', () => {
    expect(card().find('[data-testid="card-progress"]').exists()).toBe(false);
  });

  it('marks an overdue due date (error state), and a today and an upcoming one differently', () => {
    const overdue = card({ dueDate: '2026-11-28' });
    expect(overdue.get('[data-testid="due-chip"]').attributes('data-state')).toBe('overdue');
    expect(overdue.get('[data-testid="due-chip"]').text()).toMatch(/^Overdue/);
    expect(card({ dueDate: '2026-12-01' }).get('[data-testid="due-chip"]').text()).toBe(
      'Due today',
    );
    expect(card({ dueDate: '2026-12-02' }).get('[data-testid="due-chip"]').text()).toBe(
      'Due tomorrow',
    );
    const later = card({ dueDate: '2026-12-20' }).get('[data-testid="due-chip"]');
    expect(later.attributes('data-state')).toBe('upcoming');
  });

  it('a completed note is not overdue and says completed', () => {
    const wrapper = card({ dueDate: '2026-11-01', completed: true });
    expect(wrapper.get('[data-testid="due-chip"]').attributes('data-state')).toBe('done');
    expect(wrapper.find('[data-testid="card-completed"]').exists()).toBe(true);
    expect(wrapper.classes()).toContain('is-completed');
  });

  it('shows the pinned icon (with a text alternative), the customer and the reminder', () => {
    const wrapper = card({
      pinned: true,
      type: 'delivery',
      customerName: 'Sara',
      reminder: { date: '2026-12-02', time: '18:00', timezone: 'Asia/Riyadh' },
    });
    expect(wrapper.find('[data-testid="card-pin"]').text()).toBe('Pinned');
    expect(wrapper.text()).toContain('For Sara');
    expect(wrapper.text()).toContain('Reminder');
  });

  it('falls back to "Untitled" and opens when pressed', async () => {
    const wrapper = card({ title: '', body: 'only text' });
    expect(wrapper.text()).toContain('Untitled');
    await wrapper.get('button.nb-card__main').trigger('click');
    expect(wrapper.emitted('open')).toHaveLength(1);
  });

  it('shows "not saved yet" with a retry button and emits retry', async () => {
    const wrapper = mount(NoteCard, {
      props: { note: note(), status: 'unsaved', today: '2026-12-01', locale: 'en' },
      global: global(),
    });
    expect(wrapper.get('[data-testid="sync-unsaved"]').text()).toContain('Not saved yet');
    await wrapper.get('[data-testid="sync-retry"]').trigger('click');
    expect(wrapper.emitted('retry')).toHaveLength(1);
  });

  it('renders in Arabic with Arabic labels and numerals', () => {
    const wrapper = card(
      {
        type: 'checklist',
        title: 'مشتريات الأسبوع',
        category: 'shopping',
        dueDate: '2026-11-28',
        items: [item(1, true), item(2)],
      },
      'ar',
    );
    expect(wrapper.text()).toContain('المشتريات');
    expect(wrapper.text()).toContain('متأخرة');
    expect(wrapper.get('[data-testid="card-progress"]').text()).toContain('١ من ٢');
  });
});

describe('DueChip', () => {
  it('is an error-coloured chip when overdue', () => {
    const wrapper = mount(DueChip, {
      props: { dueDate: '2026-11-01', completed: false, today: '2026-12-01', locale: 'en' },
      global: global(),
    });
    expect(wrapper.classes()).toContain('is-overdue');
  });
});

describe('ChecklistView', () => {
  it('shows each item as a checkbox with its state and quantity, and emits the id on tap', async () => {
    const wrapper = mount(ChecklistView, {
      props: { items: [item(1, true), item(2, false, '8 mm')] },
      global: global(),
    });
    const rows = wrapper.findAll('[data-testid="check-item"]');
    expect(rows.map((r) => r.attributes('aria-checked'))).toEqual(['true', 'false']);
    expect(rows[1]?.text()).toContain('8 mm');
    await rows[1]?.trigger('click');
    expect(wrapper.emitted('toggle')?.[0]).toEqual([item(2).id]);
  });
});

describe('ItemsEditor', () => {
  function editor(items: ChecklistItem[], shopping = false) {
    return mount(ItemsEditor, {
      props: {
        modelValue: items,
        shopping,
        errors: {},
        'onUpdate:modelValue': (next: ChecklistItem[]) => {
          void wrapper.setProps({ modelValue: next });
        },
      },
      global: global(),
      attachTo: document.body,
    });
    // `wrapper` is assigned below; the handler only runs after mount.
  }
  let wrapper: ReturnType<typeof editor>;
  const texts = () =>
    wrapper.findAll<HTMLInputElement>('[data-item-text]').map((input) => input.element.value);

  it('reorders items with the up and down buttons', async () => {
    wrapper = editor([item(1), item(2), item(3)]);
    await wrapper.findAll('[data-testid="item-down"]')[0]?.trigger('click');
    expect(texts()).toEqual(['Item 2', 'Item 1', 'Item 3']);
    await wrapper.findAll('[data-testid="item-up"]')[2]?.trigger('click');
    expect(texts()).toEqual(['Item 2', 'Item 3', 'Item 1']);
    // the first can't go up, the last can't go down
    expect(wrapper.findAll('[data-testid="item-up"]')[0]?.attributes('disabled')).toBeDefined();
    expect(wrapper.findAll('[data-testid="item-down"]')[2]?.attributes('disabled')).toBeDefined();
    wrapper.unmount();
  });

  it('adds an item with a fresh UUIDv7 id and removes one', async () => {
    wrapper = editor([item(1)]);
    await wrapper.get('[data-testid="item-add"]').trigger('click');
    expect(wrapper.findAll('[data-testid="item-row"]')).toHaveLength(2);
    const ids = (wrapper.props('modelValue') as ChecklistItem[]).map((i) => i.id);
    expect(ids[1]).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-/u);
    await wrapper.findAll('[data-testid="item-remove"]')[0]?.trigger('click');
    expect(wrapper.findAll('[data-testid="item-row"]')).toHaveLength(1);
    wrapper.unmount();
  });

  it('has a quantity field only on shopping lists, and ticks an item', async () => {
    wrapper = editor([item(1)], false);
    expect(wrapper.find('.nb-item__qty').exists()).toBe(false);
    wrapper.unmount();
    wrapper = editor([item(1)], true);
    expect(wrapper.find('.nb-item__qty').exists()).toBe(true);
    await wrapper.get('.nb-item__qty').setValue('3 skeins');
    expect((wrapper.props('modelValue') as ChecklistItem[])[0]?.quantity).toBe('3 skeins');
    await wrapper.get('.nb-item__check').trigger('click');
    expect((wrapper.props('modelValue') as ChecklistItem[])[0]?.done).toBe(true);
    wrapper.unmount();
  });
});

describe('SyncBadge', () => {
  it('shows nothing for a saved or saving note', () => {
    for (const status of ['synced', 'saving'] as const) {
      const wrapper = mount(SyncBadge, { props: { status }, global: global() });
      expect(wrapper.html()).toBe('<!--v-if-->');
    }
  });
  it('asks for a decision on a conflict', async () => {
    const wrapper = mount(SyncBadge, { props: { status: 'conflict' }, global: global() });
    await wrapper.get('[data-testid="sync-resolve"]').trigger('click');
    expect(wrapper.emitted('resolve')).toHaveLength(1);
  });
});

describe('dialogs', () => {
  it('NotebookDialog is an alertdialog that only exists while open and closes on Escape', async () => {
    const wrapper = mount(NotebookDialog, {
      props: { open: false, title: 'Title', body: 'Body' },
      global: global(),
      attachTo: document.body,
    });
    expect(wrapper.find('[role="alertdialog"]').exists()).toBe(false);
    await wrapper.setProps({ open: true });
    const dialog = wrapper.get('[role="alertdialog"]');
    expect(dialog.attributes('aria-modal')).toBe('true');
    expect(wrapper.get('h2').text()).toBe('Title');
    await dialog.trigger('keydown', { key: 'Escape' });
    expect(wrapper.emitted('close')).toHaveLength(1);
    wrapper.unmount();
  });

  it('a choice that must be made ignores Escape and the backdrop', async () => {
    const wrapper = mount(ConflictDialog, { props: { open: true }, global: global() });
    expect(wrapper.text()).toContain('Changed somewhere else');
    await wrapper.get('[role="alertdialog"]').trigger('keydown', { key: 'Escape' });
    await wrapper.get('.nb-dialog__backdrop').trigger('click');
    expect(wrapper.emitted('close')).toBeUndefined();
    await wrapper.get('[data-testid="conflict-mine"]').trigger('click');
    await wrapper.get('[data-testid="conflict-theirs"]').trigger('click');
    expect(wrapper.emitted('mine')).toHaveLength(1);
    expect(wrapper.emitted('theirs')).toHaveLength(1);
  });
});

describe('NotebookPrototypeNote (mock mode only)', () => {
  it('labels the notebook as simulated in mock mode', () => {
    const wrapper = mount(NotebookPrototypeNote, { props: { mode: 'mock' }, global: global() });
    expect(wrapper.get('[data-testid="notebook-prototype"]').text()).toContain('simulated');
  });
  it.each(['local', 'staging'] as const)('shows nothing in %s mode', (mode) => {
    const wrapper = mount(NotebookPrototypeNote, { props: { mode }, global: global() });
    expect(wrapper.find('[data-testid="notebook-prototype"]').exists()).toBe(false);
  });
});
