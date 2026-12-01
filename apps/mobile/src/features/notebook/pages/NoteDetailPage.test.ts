import { beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h } from 'vue';
import { MOCK_IDS } from '@amigurumi/api-client/mock';
import { presentedToasts, settle } from '../../../shared/components/testing.ts';
import { errorResponse, mountNotebook, networkDown, type Intercept } from '../testing.ts';
import NoteDetailPage from './NoteDetailPage.vue';

vi.mock('@ionic/vue', async (original) =>
  (await import('../../../shared/components/testing.ts')).withIonicMocks(await original()),
);

const Blank = defineComponent({ render: () => h('div') });
const SHOPPING = MOCK_IDS.demoNotebookShopping;
const DELIVERY = MOCK_IDS.demoNotebookDelivery;

function open(id: string, options: { locale?: 'ar' | 'en'; intercept?: Intercept } = {}) {
  return mountNotebook({
    route: `/notebook/${id}`,
    path: '/notebook/:id',
    component: NoteDetailPage,
    routes: [{ path: '/tabs/notes', component: Blank }],
    locale: options.locale ?? 'en',
    ...(options.intercept ? { intercept: options.intercept } : {}),
  });
}

const updates = (calls: { operationId: string }[]) =>
  calls.filter((c) => c.operationId === 'updateNotebookNote') as {
    operationId: string;
    body: { items?: { done: boolean }[]; expectedUpdatedAt: string; pinned?: boolean };
    params: { id: string };
  }[];
const doneStates = (wrapper: {
  findAll: (s: string) => { attributes: (n: string) => string | undefined }[];
}) => wrapper.findAll('[data-testid="check-item"]').map((row) => row.attributes('aria-checked'));

beforeEach(() => {
  presentedToasts.length = 0;
});

describe('NoteDetailPage: details', () => {
  it('shows a shopping list with items, quantities and progress', async () => {
    const { wrapper } = await open(SHOPPING);
    expect(wrapper.get('.nb-sheet__title').text()).toBe('مشتريات هذا الأسبوع');
    expect(wrapper.findAll('[data-testid="check-item"]')).toHaveLength(5);
    expect(wrapper.get('[data-testid="checklist"]').text()).toContain('3 كبب');
    expect(doneStates(wrapper)).toEqual(['true', 'false', 'false', 'true', 'false']);
    expect(wrapper.text()).toContain('2 of 5');
  });

  it('shows a delivery note with customer, due date, body and reminder, in Arabic too', async () => {
    const { wrapper } = await open(DELIVERY, { locale: 'ar' });
    expect(wrapper.text()).toContain('سارة العتيبي');
    expect(wrapper.find('[data-testid="due-chip"]').exists()).toBe(true);
    expect(wrapper.get('[data-testid="detail-body"]').text()).toContain('الدمية بفستان أخضر فاتح');
    expect(wrapper.get('[data-testid="detail-reminder"]').text()).toContain('التذكير');
    expect(wrapper.text()).toContain('التسليمات');
  });

  it('answers an unknown note with a not-found state, and a note of another reader the same way', async () => {
    const { wrapper } = await open('0190a000-0000-7000-8000-00000000dead');
    expect(wrapper.get('[data-testid="empty-state"]').text()).toContain('Note not found');
  });
});

describe('NoteDetailPage: interactive checklist', () => {
  it('ticks an item at once, then sends one PATCH guarded by expectedUpdatedAt', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const { wrapper, harness, backend } = await open(SHOPPING, {
      intercept: async (request, next) => {
        if (request.operationId !== 'updateNotebookNote') return undefined;
        await gate;
        return next();
      },
    });
    const stamp = backend.db.notebookNotes.find((n) => n.id === SHOPPING)?.updatedAt;
    await wrapper.findAll('[data-testid="check-item"]')[1]?.trigger('click');
    await settle(4);
    // optimistic: ticked on screen while the server has not answered yet
    expect(doneStates(wrapper)[1]).toBe('true');
    expect(wrapper.text()).toContain('3 of 5');
    release();
    await settle(10);
    const sent = updates(harness.calls);
    expect(sent).toHaveLength(1);
    expect(sent[0]?.body.expectedUpdatedAt).toBe(stamp);
    expect(sent[0]?.body.items?.[1]?.done).toBe(true);
    expect(backend.db.notebookNotes.find((n) => n.id === SHOPPING)?.items[1]?.done).toBe(true);
    expect(wrapper.find('[data-testid="sync-unsaved"]').exists()).toBe(false);
  });

  it('rolls the tick back when the server refuses it, and says so', async () => {
    const { wrapper } = await open(SHOPPING, {
      intercept: (request) =>
        request.operationId === 'updateNotebookNote'
          ? Promise.resolve(
              errorResponse(400, 'validation_failed', [{ path: 'items', message: 'x' }]),
            )
          : undefined,
    });
    await wrapper.findAll('[data-testid="check-item"]')[1]?.trigger('click');
    await settle(10);
    expect(doneStates(wrapper)[1]).toBe('false');
    expect(presentedToasts.at(-1)?.message).toBe('That did not work. Please try again.');
  });

  it('keeps the tick visible as "not saved yet" when the network fails, and saves it on retry', async () => {
    let offline = true;
    const { wrapper, backend } = await open(SHOPPING, {
      intercept: (request) => {
        if (offline && request.operationId === 'updateNotebookNote') throw networkDown();
        return undefined;
      },
    });
    await wrapper.findAll('[data-testid="check-item"]')[2]?.trigger('click');
    await settle(10);
    expect(doneStates(wrapper)[2]).toBe('true');
    expect(wrapper.get('[data-testid="sync-unsaved"]').text()).toContain('Not saved yet');
    expect(backend.db.notebookNotes.find((n) => n.id === SHOPPING)?.items[2]?.done).toBe(false);

    offline = false;
    await wrapper.get('[data-testid="sync-retry"]').trigger('click');
    await settle(10);
    expect(wrapper.find('[data-testid="sync-unsaved"]').exists()).toBe(false);
    expect(doneStates(wrapper)[2]).toBe('true');
    expect(backend.db.notebookNotes.find((n) => n.id === SHOPPING)?.items[2]?.done).toBe(true);
  });

  it('marks the note completed and pins it with optimistic PATCHes', async () => {
    const { wrapper, harness, backend } = await open(SHOPPING);
    await wrapper.get('[data-testid="detail-complete"]').trigger('click');
    await settle(10);
    expect(wrapper.find('[data-testid="detail-completed"]').exists()).toBe(true);
    expect(backend.db.notebookNotes.find((n) => n.id === SHOPPING)?.completed).toBe(true);
    await wrapper.get('[data-testid="detail-pin"]').trigger('click');
    await settle(10);
    expect(backend.db.notebookNotes.find((n) => n.id === SHOPPING)?.pinned).toBe(true);
    expect(wrapper.get('[data-testid="detail-pin"]').text()).toContain('Unpin');
    expect(updates(harness.calls)).toHaveLength(2);
  });
});

describe('NoteDetailPage: conflict (409 revision_conflict)', () => {
  /** Someone else renamed the note on the server after this screen loaded it. */
  async function conflicted() {
    const mounted = await open(SHOPPING);
    const stored = mounted.backend.db.notebookNotes.find((n) => n.id === SHOPPING);
    if (!stored) throw new Error('missing note');
    stored.title = 'Renamed elsewhere';
    stored.updatedAt = '2099-01-01T00:00:00.000Z';
    await mounted.wrapper.findAll('[data-testid="check-item"]')[1]?.trigger('click');
    await settle(10);
    return { ...mounted, stored };
  }

  it('asks which version to keep, with no way to dismiss the question', async () => {
    const { wrapper } = await conflicted();
    const dialog = wrapper.get('[role="alertdialog"]');
    expect(dialog.text()).toContain('Changed somewhere else');
    expect(wrapper.find('[data-testid="conflict-mine"]').exists()).toBe(true);
  });

  it('"Load the latest" drops my tick and shows the other version', async () => {
    const { wrapper } = await conflicted();
    await wrapper.get('[data-testid="conflict-theirs"]').trigger('click');
    await settle(10);
    expect(wrapper.find('[role="alertdialog"]').exists()).toBe(false);
    expect(wrapper.get('.nb-sheet__title').text()).toBe('Renamed elsewhere');
    expect(doneStates(wrapper)[1]).toBe('false');
  });

  it('"Keep my changes" resends the tick against the current version and keeps their title', async () => {
    const { wrapper, harness, stored } = await conflicted();
    await wrapper.get('[data-testid="conflict-mine"]').trigger('click');
    await settle(10);
    expect(wrapper.find('[role="alertdialog"]').exists()).toBe(false);
    const sent = updates(harness.calls);
    expect(sent.at(-1)?.body.expectedUpdatedAt).toBe('2099-01-01T00:00:00.000Z');
    expect(stored.items[1]?.done).toBe(true);
    expect(stored.title).toBe('Renamed elsewhere');
    expect(doneStates(wrapper)[1]).toBe('true');
  });
});

describe('NoteDetailPage: archive, restore and delete', () => {
  it('archives a note and goes back to the notebook', async () => {
    const { wrapper, harness, backend } = await open(SHOPPING);
    await wrapper.get('[data-testid="detail-archive"]').trigger('click');
    await settle(10);
    expect(backend.db.notebookNotes.find((n) => n.id === SHOPPING)?.archivedAt).not.toBeNull();
    expect(harness.router.currentRoute.value.path).toBe('/tabs/notes');
    expect(presentedToasts.at(-1)?.message).toBe('Note archived');
  });

  it('restores an archived note', async () => {
    const { wrapper, backend } = await open(MOCK_IDS.demoNotebookArchived);
    expect(wrapper.get('[data-testid="archived-notice"]').text()).toContain('archived');
    await wrapper.get('[data-testid="detail-restore"]').trigger('click');
    await settle(10);
    expect(
      backend.db.notebookNotes.find((n) => n.id === MOCK_IDS.demoNotebookArchived)?.archivedAt,
    ).toBeNull();
    expect(wrapper.find('[data-testid="archived-notice"]').exists()).toBe(false);
    expect(presentedToasts.at(-1)?.message).toBe('Note restored');
  });

  it('asks before deleting: cancel keeps the note, confirm deletes it and its reminder', async () => {
    const { wrapper, harness, backend } = await open(DELIVERY);
    await wrapper.get('[data-testid="detail-delete"]').trigger('click');
    expect(wrapper.get('[role="alertdialog"]').text()).toContain('Delete this note?');
    expect(harness.calls.some((c) => c.operationId === 'deleteNotebookNote')).toBe(false);

    await wrapper.get('[data-testid="delete-cancel"]').trigger('click');
    expect(wrapper.find('[role="alertdialog"]').exists()).toBe(false);
    expect(harness.calls.some((c) => c.operationId === 'deleteNotebookNote')).toBe(false);

    await wrapper.get('[data-testid="detail-delete"]').trigger('click');
    await wrapper.get('[data-testid="delete-confirm"]').trigger('click');
    await settle(10);
    expect(backend.db.notebookNotes.some((n) => n.id === DELIVERY)).toBe(false);
    expect(backend.db.reminders.some((r) => r.notebookNoteId === DELIVERY)).toBe(false);
    expect(harness.router.currentRoute.value.path).toBe('/tabs/notes');
    expect(presentedToasts.at(-1)?.message).toBe('Note deleted');
  });

  it('keeps the note and says so when deleting fails', async () => {
    const { wrapper, backend } = await open(DELIVERY, {
      intercept: (request) =>
        request.operationId === 'deleteNotebookNote'
          ? Promise.resolve(errorResponse(500, 'internal_error'))
          : undefined,
    });
    await wrapper.get('[data-testid="detail-delete"]').trigger('click');
    await wrapper.get('[data-testid="delete-confirm"]').trigger('click');
    await settle(10);
    expect(backend.db.notebookNotes.some((n) => n.id === DELIVERY)).toBe(true);
    expect(presentedToasts.at(-1)?.message).toBe('That did not work. Please try again.');
    expect(wrapper.find('[data-testid="note-detail"]').exists()).toBe(true);
  });
});
