import { afterEach, describe, expect, it } from 'vitest';
import { h } from 'vue';
import { mount } from '@vue/test-utils';
import { createAppI18n } from '@amigurumi/localization';
import ConfirmDialog from './ConfirmDialog.vue';
import DataTable from './DataTable.vue';
import Pagination from './Pagination.vue';
import { col } from './table.ts';

const i18n = createAppI18n('en');

interface Row {
  id: string;
  name: string;
  views: number;
}
const rows: Row[] = [
  { id: 'a', name: 'Ellie', views: 10 },
  { id: 'b', name: 'Lumi', views: 5 },
];
const columns = [
  col<Row>('name', 'Name', { rowHeader: true, sortable: true }),
  col<Row>('views', 'Views', { sortable: true, end: true }),
  col<Row>('notes', 'Notes'),
];

function mountTable(props: Record<string, unknown> = {}) {
  return mount(DataTable<Row>, {
    props: { columns, data: rows, caption: 'Patterns', ...props },
    slots: {
      'cell-name': (slot: { row: Row }) => h('b', slot.row.name),
      'cell-views': (slot: { row: Row }) => h('span', String(slot.row.views)),
      empty: () => h('p', 'Nothing here'),
    },
    global: { plugins: [i18n] },
  });
}

describe('DataTable', () => {
  it('renders a real table with scoped headers and a row header cell', () => {
    const wrapper = mountTable();
    expect(wrapper.find('table').exists()).toBe(true);
    const heads = wrapper.findAll('thead th');
    expect(heads).toHaveLength(3);
    expect(heads.every((th) => th.attributes('scope') === 'col')).toBe(true);
    expect(wrapper.findAll('tbody th[scope="row"]')).toHaveLength(2);
    expect(wrapper.find('caption').text()).toBe('Patterns');
  });

  it('exposes sort state with aria-sort and emits the clicked column', async () => {
    const wrapper = mountTable({ sort: { id: 'views', desc: true } });
    const [name, views, notes] = wrapper.findAll('thead th');
    expect(name?.attributes('aria-sort')).toBe('none');
    expect(views?.attributes('aria-sort')).toBe('descending');
    expect(notes?.attributes('aria-sort')).toBeUndefined();

    await name?.find('button').trigger('click');
    expect(wrapper.emitted('sort')).toEqual([['name']]);
  });

  it('shows ascending when the sort is not descending', () => {
    const wrapper = mountTable({ sort: { id: 'name', desc: false } });
    expect(wrapper.findAll('thead th')[0]?.attributes('aria-sort')).toBe('ascending');
  });

  it('shows skeleton rows while loading and no data rows', () => {
    const wrapper = mountTable({ loading: true, skeletonRows: 3 });
    expect(wrapper.find('table').attributes('aria-busy')).toBe('true');
    expect(wrapper.findAll('tbody tr')).toHaveLength(3);
    expect(wrapper.text()).not.toContain('Ellie');
  });

  it('renders the empty slot when there are no rows', () => {
    const wrapper = mountTable({ data: [] });
    expect(wrapper.text()).toContain('Nothing here');
  });

  it('marks the selected row', () => {
    const wrapper = mountTable({ selectedId: 'b', getRowId: (r: Row) => r.id });
    const selected = wrapper.findAll('tbody tr.is-selected');
    expect(selected).toHaveLength(1);
    expect(selected[0]?.text()).toContain('Lumi');
  });
});

describe('Pagination', () => {
  const mountPager = (page: number, total = 88) =>
    mount(Pagination, {
      props: { page, pageSize: 8, total, noun: 'patterns' },
      global: { plugins: [i18n] },
    });

  it('summarises the visible range and marks the current page', () => {
    const wrapper = mountPager(2);
    expect(wrapper.text()).toContain('Showing 9–16 of 88');
    const current = wrapper.find('[aria-current="page"]');
    expect(current.text()).toBe('2');
  });

  it('emits the new page and disables previous on the first page', async () => {
    const wrapper = mountPager(1);
    expect(wrapper.find('button[aria-label="Previous page"]').attributes('disabled')).toBeDefined();
    await wrapper.find('button[aria-label="Next page"]').trigger('click');
    expect(wrapper.emitted('update:page')).toEqual([[2]]);
    await wrapper.find('button[aria-label="Page 11"]').trigger('click');
    expect(wrapper.emitted('update:page')?.[1]).toEqual([11]);
  });

  it('hides the pager for a single page', () => {
    const wrapper = mountPager(1, 5);
    expect(wrapper.find('ul').exists()).toBe(false);
    expect(wrapper.text()).toContain('Showing 1–5 of 5');
  });

  it('says so when there are no results', () => {
    expect(mountPager(1, 0).text()).toContain('No results');
  });
});

describe('ConfirmDialog', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  function mountDialog(props: Record<string, unknown> = {}) {
    const opener = document.createElement('button');
    opener.textContent = 'open';
    document.body.append(opener);
    opener.focus();
    const wrapper = mount(ConfirmDialog, {
      props: { open: false, title: 'Delete?', confirmLabel: 'Delete', tone: 'danger', ...props },
      slots: { default: 'Body text' },
      attachTo: document.body,
      global: { plugins: [i18n] },
    });
    return { wrapper, opener };
  }

  it('is an accessible modal that focuses the safe choice first', async () => {
    const { wrapper } = mountDialog();
    await wrapper.setProps({ open: true });
    await new Promise((r) => setTimeout(r, 0));
    const dialog = document.body.querySelector('[role="dialog"]');
    expect(dialog?.getAttribute('aria-modal')).toBe('true');
    expect(dialog?.getAttribute('aria-labelledby')).toBeTruthy();
    expect(document.activeElement?.textContent).toContain('Cancel');
  });

  it('cancels on Escape and returns focus to the element that opened it', async () => {
    const { wrapper, opener } = mountDialog();
    await wrapper.setProps({ open: true });
    await new Promise((r) => setTimeout(r, 0));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(wrapper.emitted('cancel')).toHaveLength(1);
    await wrapper.setProps({ open: false });
    expect(document.activeElement).toBe(opener);
  });

  it('keeps Tab focus inside the dialog', async () => {
    const { wrapper } = mountDialog();
    await wrapper.setProps({ open: true });
    await new Promise((r) => setTimeout(r, 0));
    const buttons = [
      ...document.body.querySelectorAll<HTMLButtonElement>('[role="dialog"] button'),
    ];
    buttons[buttons.length - 1]?.focus();
    document.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }),
    );
    expect(document.activeElement).toBe(buttons[0]);
  });

  it('emits confirm and ignores cancel while busy', async () => {
    const { wrapper } = mountDialog();
    await wrapper.setProps({ open: true });
    const confirm = [...document.body.querySelectorAll('button')].find((b) =>
      b.textContent.includes('Delete'),
    );
    confirm?.click();
    expect(wrapper.emitted('confirm')).toHaveLength(1);

    await wrapper.setProps({ busy: true });
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(wrapper.emitted('cancel')).toBeUndefined();
  });

  it('shows an inline error', async () => {
    const { wrapper } = mountDialog({ error: 'Not allowed' });
    await wrapper.setProps({ open: true });
    expect(document.body.querySelector('[role="alert"]')?.textContent).toBe('Not allowed');
  });
});
