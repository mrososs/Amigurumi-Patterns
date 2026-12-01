import { beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h } from 'vue';
import { isNavigationFailure } from 'vue-router';
import { MOCK_IDS } from '@amigurumi/api-client/mock';
import { presentedToasts, settle } from '../../../shared/components/testing.ts';
import { useNotebookStore } from '../composables/useNotebook.ts';
import { errorResponse, mountNotebook, networkDown, type Intercept } from '../testing.ts';
import NoteEditorPage from './NoteEditorPage.vue';

vi.mock('@ionic/vue', async (original) =>
  (await import('../../../shared/components/testing.ts')).withIonicMocks(await original()),
);

const Blank = defineComponent({ render: () => h('div') });

function create(type: string, options: { intercept?: Intercept; locale?: 'ar' | 'en' } = {}) {
  return mountNotebook({
    route: `/notebook/new?type=${type}`,
    path: '/notebook/new',
    component: NoteEditorPage,
    routes: [
      { path: '/notebook/:id', component: Blank },
      { path: '/tabs/notes', component: Blank },
    ],
    locale: options.locale ?? 'en',
    ...(options.intercept ? { intercept: options.intercept } : {}),
  });
}

function edit(id: string, options: { intercept?: Intercept } = {}) {
  return mountNotebook({
    route: `/notebook/${id}/edit`,
    path: '/notebook/:id/edit',
    component: NoteEditorPage,
    routes: [
      { path: '/notebook/:id', component: Blank },
      { path: '/tabs/notes', component: Blank },
    ],
    locale: 'en',
    ...(options.intercept ? { intercept: options.intercept } : {}),
  });
}

type Mounted = Awaited<ReturnType<typeof create>>['wrapper'];
const titleInput = (wrapper: Mounted) => wrapper.get('[data-testid="field-title"] input');
const calls = (harness: { calls: { operationId: string }[] }, id: string) =>
  harness.calls.filter((c) => c.operationId === id) as {
    operationId: string;
    body: Record<string, unknown>;
    params: { id: string };
  }[];

beforeEach(() => {
  presentedToasts.length = 0;
});

describe('NoteEditorPage: create', () => {
  it('creates a delivery note with customer, due date and a reminder (client UUIDv7 id, device time zone)', async () => {
    const { wrapper, harness, backend } = await create('delivery');
    await titleInput(wrapper).setValue('Delivery for Lina');
    await wrapper.get('[data-testid="field-customer"] input').setValue('Lina Haddad');
    await wrapper.get('[data-testid="due-input"]').setValue('2026-12-20');
    // reminder: off by default, on shows date and time and the delivery hint
    expect(wrapper.find('[data-testid="reminder-date"]').exists()).toBe(false);
    await wrapper.get('[data-testid="reminder-toggle"] input').setValue(true);
    await wrapper.get('[data-testid="reminder-date"]').setValue('2026-12-19');
    await wrapper.get('[data-testid="reminder-time"]').setValue('18:30');
    expect(wrapper.get('[data-testid="reminder-hint"]').text()).toContain(
      'delivered as notifications on this device',
    );
    await wrapper.get('[data-testid="editor-save-bottom"]').trigger('click');
    await settle(10);

    const sent = calls(harness, 'createNotebookNote');
    expect(sent).toHaveLength(1);
    const body = sent[0]?.body ?? {};
    expect(body).toMatchObject({
      type: 'delivery',
      title: 'Delivery for Lina',
      customerName: 'Lina Haddad',
      category: 'deliveries',
      dueDate: '2026-12-20',
      reminder: {
        date: '2026-12-19',
        time: '18:30',
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      },
    });
    expect(body.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u,
    );
    // stored by the (mock) server, mirrored into the one reminders list, and the reader lands on the note
    const stored = backend.db.notebookNotes.find((n) => n.id === body.id);
    expect(stored?.customerName).toBe('Lina Haddad');
    expect(
      backend.db.reminders.some((r) => r.notebookNoteId === body.id && r.repeat === 'once'),
    ).toBe(true);
    expect(harness.router.currentRoute.value.path).toBe(`/notebook/${String(body.id)}`);
    expect(presentedToasts.at(-1)?.message).toBe('Note saved');
  });

  it('creates a shopping list with quantities, dropping blank rows', async () => {
    const { wrapper, harness } = await create('shopping');
    await titleInput(wrapper).setValue('Market list');
    await wrapper.get('[data-testid="item-add"]').trigger('click');
    await wrapper.get('[data-item-text]').setValue('Cotton yarn');
    await wrapper.get('.nb-item__qty').setValue('3 skeins');
    await wrapper.get('[data-testid="item-add"]').trigger('click');
    await wrapper.get('[data-testid="item-add"]').trigger('click'); // a blank row the reader forgot
    await wrapper.findAll('[data-item-text]')[1]?.setValue('Safety eyes');
    await wrapper.get('[data-testid="editor-save-bottom"]').trigger('click');
    await settle(10);

    const body = calls(harness, 'createNotebookNote')[0]?.body as {
      type: string;
      items: { text: string; quantity: string | null; done: boolean }[];
    };
    expect(body.type).toBe('shopping');
    expect(body.items.map((i) => [i.text, i.quantity, i.done])).toEqual([
      ['Cotton yarn', '3 skeins', false],
      ['Safety eyes', null, false],
    ]);
  });

  it('creates a checklist and a plain note', async () => {
    const checklist = await create('checklist');
    await titleInput(checklist.wrapper).setValue('Before the fair');
    await checklist.wrapper.get('[data-testid="item-add"]').trigger('click');
    await checklist.wrapper.get('[data-item-text]').setValue('Price tags');
    expect(checklist.wrapper.find('.nb-item__qty').exists()).toBe(false);
    await checklist.wrapper.get('[data-testid="editor-save-bottom"]').trigger('click');
    await settle(10);
    expect(calls(checklist.harness, 'createNotebookNote')[0]?.body).toMatchObject({
      type: 'checklist',
      category: 'general',
    });

    const plain = await create('note');
    await plain.wrapper.get('[data-testid="field-body"] textarea').setValue('Hook sizes: 3 mm');
    await plain.wrapper.get('[data-testid="editor-save-bottom"]').trigger('click');
    await settle(10);
    expect(calls(plain.harness, 'createNotebookNote')[0]?.body).toMatchObject({
      type: 'note',
      title: '',
      body: 'Hook sizes: 3 mm',
    });
  });

  it('shows translated field errors by path and sends nothing for an empty note', async () => {
    const { wrapper, harness } = await create('note');
    await wrapper.get('[data-testid="editor-save-bottom"]').trigger('click');
    await settle(4);
    expect(wrapper.get('[role="alert"]').text()).toBe('Add a title, some text or an item.');
    expect(calls(harness, 'createNotebookNote')).toHaveLength(0);

    await titleInput(wrapper).setValue('x'.repeat(121));
    await wrapper.get('[data-testid="editor-save-bottom"]').trigger('click');
    await settle(4);
    expect(wrapper.get('[role="alert"]').text()).toBe('The title can be up to 120 characters.');
    expect(calls(harness, 'createNotebookNote')).toHaveLength(0);
  });

  it('shows Arabic validation messages', async () => {
    const { wrapper } = await create('note', { locale: 'ar' });
    await wrapper.get('[data-testid="editor-save-bottom"]').trigger('click');
    await settle(4);
    expect(wrapper.get('[role="alert"]').text()).toBe('أضيفي عنوانًا أو نصًا أو عنصرًا.');
  });

  it('translates a server 400 by details[].path and stays on the editor', async () => {
    const { wrapper, harness } = await create('note', {
      intercept: (request) =>
        request.operationId === 'createNotebookNote'
          ? Promise.resolve(
              errorResponse(400, 'validation_failed', [{ path: 'title', message: 'English text' }]),
            )
          : undefined,
    });
    await titleInput(wrapper).setValue('Hello');
    await wrapper.get('[data-testid="editor-save-bottom"]').trigger('click');
    await settle(10);
    expect(wrapper.get('[role="alert"]').text()).toBe('Add a title, some text or an item.');
    expect(wrapper.text()).not.toContain('English text');
    expect(harness.router.currentRoute.value.path).toBe('/notebook/new');
    expect(presentedToasts.at(-1)?.message).toBe('We could not save this note.');
  });

  it('keeps a note created offline as "not saved yet", then creates it once when the network is back', async () => {
    let offline = true;
    const { wrapper, harness, backend } = await create('note', {
      intercept: (request) => {
        if (offline && request.operationId === 'createNotebookNote') throw networkDown();
        return undefined;
      },
    });
    await titleInput(wrapper).setValue('Written on the train');
    await wrapper.get('[data-testid="editor-save-bottom"]').trigger('click');
    await settle(10);
    // the reader is taken to the note and told it is not saved yet
    expect(presentedToasts.at(-1)?.message).toBe('Not saved yet. We will keep trying.');
    const id = String(calls(harness, 'createNotebookNote')[0]?.body.id);
    expect(harness.router.currentRoute.value.path).toBe(`/notebook/${id}`);
    const store = useNotebookStore();
    expect(store.unconfirmed.map((v) => v.note.title)).toEqual(['Written on the train']);
    expect(store.view(id)?.status).toBe('unsaved');
    expect(backend.db.notebookNotes.some((n) => n.id === id)).toBe(false);

    offline = false;
    await store.retryAll();
    await settle(4);
    expect(backend.db.notebookNotes.filter((n) => n.id === id)).toHaveLength(1);
    expect(store.view(id)?.status).toBe('synced');
    // both attempts used the same client id: a replay can never duplicate the note
    expect(calls(harness, 'createNotebookNote').map((c) => c.body.id)).toEqual([id, id]);
  });
});

describe('NoteEditorPage: edit', () => {
  it('loads the note, sends only the changed fields with expectedUpdatedAt, and goes back', async () => {
    const id = MOCK_IDS.demoNotebookDelivery;
    const { wrapper, harness, backend } = await edit(id);
    const stamp = backend.db.notebookNotes.find((n) => n.id === id)?.updatedAt;
    expect((titleInput(wrapper).element as HTMLInputElement).value).toBe('تسليم دمية لومي لسارة');
    await titleInput(wrapper).setValue('تسليم دمية لومي لسارة (مؤكد)');
    await wrapper.get('[data-testid="editor-save-bottom"]').trigger('click');
    await settle(10);
    const sent = calls(harness, 'updateNotebookNote');
    expect(sent).toHaveLength(1);
    expect(sent[0]?.body).toEqual({
      title: 'تسليم دمية لومي لسارة (مؤكد)',
      expectedUpdatedAt: stamp,
    });
    expect(backend.db.notebookNotes.find((n) => n.id === id)?.title).toContain('مؤكد');
    expect(harness.router.currentRoute.value.path).toBe(`/notebook/${id}`);
  });

  it('keeps the reminder editable: changing it updates the linked reminder through the note', async () => {
    const id = MOCK_IDS.demoNotebookDelivery;
    const { wrapper, backend } = await edit(id);
    await wrapper.get('[data-testid="reminder-time"]').setValue('08:15');
    await wrapper.get('[data-testid="editor-save-bottom"]').trigger('click');
    await settle(10);
    const linked = backend.db.reminders.find((r) => r.notebookNoteId === id);
    expect(linked?.time).toBe('08:15');
    expect(linked?.repeat).toBe('once');
  });

  it('offers a changed-elsewhere choice on a 409, and "Keep my changes" saves them', async () => {
    const id = MOCK_IDS.demoNotebookShopping;
    const { wrapper, backend } = await edit(id);
    const stored = backend.db.notebookNotes.find((n) => n.id === id);
    if (!stored) throw new Error('missing');
    stored.body = 'Added on another device';
    stored.updatedAt = '2099-01-01T00:00:00.000Z';
    await titleInput(wrapper).setValue('My new title');
    await wrapper.get('[data-testid="editor-save-bottom"]').trigger('click');
    await settle(10);
    expect(wrapper.get('[role="alertdialog"]').text()).toContain('Changed somewhere else');
    await wrapper.get('[data-testid="conflict-mine"]').trigger('click');
    await settle(10);
    expect(stored.title).toBe('My new title');
    expect(stored.body).toBe('Added on another device');
  });

  it('"Load the latest" replaces the form with the other version', async () => {
    const id = MOCK_IDS.demoNotebookShopping;
    const { wrapper, backend } = await edit(id);
    const stored = backend.db.notebookNotes.find((n) => n.id === id);
    if (!stored) throw new Error('missing');
    stored.title = 'Theirs';
    stored.updatedAt = '2099-01-01T00:00:00.000Z';
    await titleInput(wrapper).setValue('Mine');
    await wrapper.get('[data-testid="editor-save-bottom"]').trigger('click');
    await settle(10);
    await wrapper.get('[data-testid="conflict-theirs"]').trigger('click');
    await settle(10);
    expect(wrapper.find('[role="alertdialog"]').exists()).toBe(false);
    expect((titleInput(wrapper).element as HTMLInputElement).value).toBe('Theirs');
  });

  it('archives and deletes (after confirmation) from the editor', async () => {
    const id = MOCK_IDS.demoNotebookShopping;
    const { wrapper, harness, backend } = await edit(id);
    await wrapper.get('[data-testid="editor-delete"]').trigger('click');
    expect(wrapper.get('[role="alertdialog"]').text()).toContain('Delete this note?');
    await wrapper.get('[data-testid="delete-cancel"]').trigger('click');
    expect(backend.db.notebookNotes.some((n) => n.id === id)).toBe(true);
    await wrapper.get('[data-testid="editor-archive"]').trigger('click');
    await settle(10);
    expect(backend.db.notebookNotes.find((n) => n.id === id)?.archivedAt).not.toBeNull();
    expect(harness.router.currentRoute.value.path).toBe('/tabs/notes');
  });
});

describe('NoteEditorPage: leaving with unsaved changes and drafts', () => {
  it('asks before leaving a changed note; "Keep editing" stays', async () => {
    const { wrapper, harness } = await create('note');
    await titleInput(wrapper).setValue('Half written');
    const navigation = harness.router.push('/tabs/notes');
    await settle(4);
    expect(wrapper.get('[role="alertdialog"]').text()).toContain('Leave without saving?');
    await wrapper.get('[data-testid="leave-stay"]').trigger('click');
    const result = await navigation;
    expect(isNavigationFailure(result)).toBe(true);
    expect(harness.router.currentRoute.value.path).toBe('/notebook/new');
    expect(wrapper.find('[role="alertdialog"]').exists()).toBe(false);
  });

  it('does not ask when nothing changed, and not after saving', async () => {
    const untouched = await create('note');
    await untouched.harness.router.push('/tabs/notes');
    expect(untouched.harness.router.currentRoute.value.path).toBe('/tabs/notes');

    const saved = await create('note');
    await titleInput(saved.wrapper).setValue('Saved note');
    await saved.wrapper.get('[data-testid="editor-save-bottom"]').trigger('click');
    await settle(10);
    expect(saved.wrapper.find('[role="alertdialog"]').exists()).toBe(false);
    expect(saved.harness.router.currentRoute.value.path).toMatch(/^\/notebook\/0/u);
  });

  it('keeps a draft when leaving, offers it when the editor is opened again, and restores it', async () => {
    const { wrapper, harness } = await create('delivery');
    await titleInput(wrapper).setValue('Order for Maya');
    await wrapper.get('[data-testid="field-customer"] input').setValue('Maya');
    const navigation = harness.router.push('/tabs/notes');
    await settle(4);
    await wrapper.get('[data-testid="leave-confirm"]').trigger('click');
    await navigation;
    expect(harness.router.currentRoute.value.path).toBe('/tabs/notes');
    expect(useNotebookStore().draftCount()).toBe(1);

    await harness.router.push('/notebook/new?type=delivery');
    await settle(6);
    expect(wrapper.get('[role="alertdialog"]').text()).toContain('Continue where you left off?');
    // not applied silently: the form is still blank until the reader answers
    expect((titleInput(wrapper).element as HTMLInputElement).value).toBe('');
    await wrapper.get('[data-testid="draft-restore"]').trigger('click');
    expect((titleInput(wrapper).element as HTMLInputElement).value).toBe('Order for Maya');
    expect(
      (wrapper.get('[data-testid="field-customer"] input').element as HTMLInputElement).value,
    ).toBe('Maya');
  });

  it('"Start fresh" discards the draft', async () => {
    const { wrapper, harness } = await create('note');
    await titleInput(wrapper).setValue('Abandoned');
    const navigation = harness.router.push('/tabs/notes');
    await settle(4);
    await wrapper.get('[data-testid="leave-confirm"]').trigger('click');
    await navigation;
    await harness.router.push('/notebook/new?type=note');
    await settle(6);
    await wrapper.get('[data-testid="draft-discard"]').trigger('click');
    expect(useNotebookStore().draftCount()).toBe(0);
    expect((titleInput(wrapper).element as HTMLInputElement).value).toBe('');
  });

  it('clears the draft after a successful save', async () => {
    const { wrapper } = await create('note');
    await titleInput(wrapper).setValue('Will be saved');
    expect(useNotebookStore().draftCount()).toBe(1);
    await wrapper.get('[data-testid="editor-save-bottom"]').trigger('click');
    await settle(10);
    expect(useNotebookStore().draftCount()).toBe(0);
  });
});
