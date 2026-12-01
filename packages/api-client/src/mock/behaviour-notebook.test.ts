import { describe, expect, it } from 'vitest';
import { NotebookNoteSchema, NotebookSummarySchema, type NotebookNote } from '@amigurumi/contracts';
import { MOCK_IDS, NOTEBOOK_BASE, uuid } from './ids.ts';
import {
  createKit,
  errorCode,
  expectApiError,
  raw,
  registerReader,
  signInDemo,
  type Kit,
} from './testkit.ts';

const NEW_ID = uuid(NOTEBOOK_BASE + 900);

async function demo(): Promise<Kit> {
  const kit = createKit();
  await signInDemo(kit);
  return kit;
}

const list = (kit: Kit, query: Record<string, unknown> = {}) =>
  kit.client.call('listNotebookNotes', { query });

const titles = async (kit: Kit, query: Record<string, unknown> = {}) =>
  (await list(kit, query)).items.map((n) => n.title);

describe('notebook fixtures', () => {
  it('seeds realistic demo notes that pass the contract', async () => {
    const kit = await demo();
    const page = await list(kit, { pageSize: 100 });
    const archived = await list(kit, { view: 'archived' });
    const all = [...page.items, ...archived.items];
    expect(all.length).toBeGreaterThanOrEqual(6);
    for (const note of all) NotebookNoteSchema.parse(note);
    const types = new Set(all.map((n) => n.type));
    expect(types).toEqual(new Set(['note', 'checklist', 'delivery', 'shopping']));
    expect(all.some((n) => n.pinned)).toBe(true);
    expect(all.some((n) => n.completed)).toBe(true);
    expect(archived.items.length).toBe(1);
    const delivery = all.find((n) => n.id === MOCK_IDS.demoNotebookDelivery);
    expect(delivery?.dueDate).not.toBeNull();
    expect(delivery?.reminder).not.toBeNull();
  });
});

describe('listNotebookNotes', () => {
  it('puts pinned notes first, then the newest update', async () => {
    const kit = await demo();
    const notes = (await list(kit)).items;
    const firstUnpinned = notes.findIndex((n) => !n.pinned);
    expect(firstUnpinned).toBeGreaterThan(0);
    expect(notes.slice(firstUnpinned).some((n) => n.pinned)).toBe(false);
    const rest = notes.slice(firstUnpinned);
    const sorted = [...rest].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    expect(rest.map((n) => n.id)).toEqual(sorted.map((n) => n.id));
  });

  it('sorts by created and by due date (notes without a date last)', async () => {
    const kit = await demo();
    const created = (await list(kit, { sort: 'created', pinned: 'false' })).items;
    expect(created.map((n) => n.createdAt)).toEqual(
      [...created.map((n) => n.createdAt)].sort().reverse(),
    );
    const due = (await list(kit, { sort: 'due', pinned: 'false' })).items;
    const dates = due.map((n) => n.dueDate);
    const firstNull = dates.indexOf(null);
    expect(firstNull).toBeGreaterThan(0);
    expect(dates.slice(firstNull).every((d) => d === null)).toBe(true);
    const dated = dates.slice(0, firstNull).filter((d): d is string => d !== null);
    expect(dated).toEqual([...dated].sort());
  });

  it('views: active hides archived notes, archived shows only them', async () => {
    const kit = await demo();
    const active = await list(kit);
    expect(active.items.some((n) => n.archivedAt !== null)).toBe(false);
    const archived = await list(kit, { view: 'archived' });
    expect(archived.items.every((n) => n.archivedAt !== null)).toBe(true);
    expect(archived.items.map((n) => n.id)).toContain(MOCK_IDS.demoNotebookArchived);
  });

  it('filters by completed, pinned, category and type', async () => {
    const kit = await demo();
    expect((await list(kit, { completed: 'true' })).items.every((n) => n.completed)).toBe(true);
    expect((await list(kit, { completed: 'false' })).items.some((n) => n.completed)).toBe(false);
    expect((await list(kit, { pinned: 'true' })).items.every((n) => n.pinned)).toBe(true);
    expect((await list(kit, { category: 'shopping' })).items.map((n) => n.id)).toEqual([
      MOCK_IDS.demoNotebookShopping,
    ]);
    expect((await list(kit, { type: 'delivery' })).items.every((n) => n.type === 'delivery')).toBe(
      true,
    );
  });

  it('searches title, body, item text and customer name with Arabic normalisation', async () => {
    const kit = await demo();
    // title (alef with hamza written as bare alef, and without diacritics)
    expect(await titles(kit, { q: 'افكار' })).toEqual(['أفكار للبازار']);
    // body, case-insensitive, English
    expect(await titles(kit, { q: 'GIFT TAGS' })).toEqual(['Order: 3 mini bunnies for Hannah']);
    // item text (teh marbuta written as heh)
    expect(await titles(kit, { q: 'ابره تطريز' })).toEqual(['مشتريات هذا الأسبوع']);
    // customer name
    expect(await titles(kit, { q: 'سارة' })).toEqual(['تسليم دمية لومي لسارة']);
    expect(await titles(kit, { q: 'nothing-matches-this' })).toEqual([]);
  });

  it('paginates with the standard envelope', async () => {
    const kit = await demo();
    const first = await list(kit, { pageSize: 3 });
    expect(first).toMatchObject({ page: 1, pageSize: 3, hasMore: true });
    expect(first.items).toHaveLength(3);
    const second = await list(kit, { pageSize: 3, page: 2 });
    expect(second.items.map((n) => n.id)).not.toContain(first.items[0]?.id);
    expect(first.total).toBe(second.total);
  });

  it('rejects an invalid query with 400 validation_failed', async () => {
    const kit = await demo();
    const res = await raw(kit, 'listNotebookNotes', {
      query: { pageSize: 500 },
      accessToken: kit.client.tokens.get()?.accessToken ?? null,
    });
    expect(res.status).toBe(400);
  });
});

describe('getNotebookSummary', () => {
  it('counts active, archived, pinned, completed and per category', async () => {
    const kit = await demo();
    const summary = NotebookSummarySchema.parse(await kit.client.call('getNotebookSummary'));
    expect(summary.active).toBe(7);
    expect(summary.archived).toBe(1);
    expect(summary.pinned).toBe(2);
    expect(summary.completed).toBe(1);
    expect(Object.values(summary.byCategory).reduce((a, b) => a + b, 0)).toBe(summary.active);
    expect(summary.byCategory.shopping).toBe(1);
  });
});

describe('createNotebookNote', () => {
  it('answers 201 for a new id and 200 with the stored note on replay', async () => {
    const kit = await demo();
    const body = { id: NEW_ID, type: 'note', title: 'Replay me', body: '' };
    const first = await raw(kit, 'createNotebookNote', {
      body,
      accessToken: kit.client.tokens.get()?.accessToken ?? null,
    });
    expect(first.status).toBe(201);
    const second = await raw(kit, 'createNotebookNote', {
      body: { ...body, title: 'Different title on replay' },
      accessToken: kit.client.tokens.get()?.accessToken ?? null,
    });
    expect(second.status).toBe(200);
    expect((second.body as NotebookNote).title).toBe('Replay me');
    const all = await list(kit, { q: 'replay me' });
    expect(all.items).toHaveLength(1);
  });

  it('applies defaults and generates an id when none is sent', async () => {
    const kit = await demo();
    const note = await kit.client.call('createNotebookNote', { body: { title: 'Just a title' } });
    expect(note).toMatchObject({
      type: 'note',
      category: 'general',
      color: 'default',
      pinned: false,
      completed: false,
      items: [],
      reminder: null,
    });
    expect(note.createdAt).toBe(note.updatedAt);
  });

  it('rejects rule violations with 400 and the field path', async () => {
    const kit = await demo();
    const token = kit.client.tokens.get()?.accessToken ?? null;
    const empty = await raw(kit, 'createNotebookNote', {
      body: { type: 'note' },
      accessToken: token,
    });
    expect(empty.status).toBe(400);
    expect(JSON.stringify(empty.body)).toContain('"path":"title"');
    const customer = await raw(kit, 'createNotebookNote', {
      body: { title: 'x', customerName: 'Someone' },
      accessToken: token,
    });
    expect(JSON.stringify(customer.body)).toContain('"path":"customerName"');
    const items = await raw(kit, 'createNotebookNote', {
      body: {
        type: 'note',
        title: 'x',
        items: [{ id: uuid(1), text: 'a', done: false, quantity: null }],
      },
      accessToken: token,
    });
    expect(JSON.stringify(items.body)).toContain('"path":"items"');
  });

  it('refuses an id that another reader already uses, without revealing the note', async () => {
    const kit = createKit();
    await registerReader(kit);
    const res = await raw(kit, 'createNotebookNote', {
      body: { id: MOCK_IDS.demoNotebookDelivery, title: 'steal' },
      accessToken: kit.client.tokens.get()?.accessToken ?? null,
    });
    expect(res.status).toBe(409);
    expect(JSON.stringify(res.body)).not.toContain('سارة');
  });
});

describe('updateNotebookNote', () => {
  it('merges the change, bumps updatedAt and returns the note', async () => {
    const kit = await demo();
    const before = await kit.client.call('getNotebookNote', {
      params: { id: MOCK_IDS.demoNotebookShopping },
    });
    const first = before.items[1];
    expect(first?.done).toBe(false);
    const items = before.items.map((i, index) => (index === 1 ? { ...i, done: true } : i));
    const after = await kit.client.call('updateNotebookNote', {
      params: { id: before.id },
      body: { items, expectedUpdatedAt: before.updatedAt },
    });
    expect(after.items[1]?.done).toBe(true);
    expect(after.updatedAt > before.updatedAt).toBe(true);
    expect(after.title).toBe(before.title);
  });

  it('answers 409 revision_conflict with the current updatedAt in details[0].message', async () => {
    const kit = await demo();
    const note = await kit.client.call('getNotebookNote', {
      params: { id: MOCK_IDS.demoNotebookShopping },
    });
    const res = await raw(kit, 'updateNotebookNote', {
      params: { id: note.id },
      body: { pinned: true, expectedUpdatedAt: '2020-01-01T00:00:00.000Z' },
      accessToken: kit.client.tokens.get()?.accessToken ?? null,
    });
    expect(res.status).toBe(409);
    expect(errorCode(res)).toBe('revision_conflict');
    const details = (res.body as { error: { details: { message: string }[] } }).error.details;
    expect(details[0]?.message).toContain(note.updatedAt);
    // Nothing changed.
    const again = await kit.client.call('getNotebookNote', { params: { id: note.id } });
    expect(again.pinned).toBe(false);
  });

  it('runs the cross-field rules on the merged note', async () => {
    const kit = await demo();
    const note = await kit.client.call('getNotebookNote', {
      params: { id: MOCK_IDS.demoNotebookShopping },
    });
    const res = await raw(kit, 'updateNotebookNote', {
      params: { id: note.id },
      body: { type: 'note', expectedUpdatedAt: note.updatedAt },
      accessToken: kit.client.tokens.get()?.accessToken ?? null,
    });
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body)).toContain('"path":"items"');
  });

  it('completing sets completedAt and pauses the reminder, un-completing resumes it', async () => {
    const clockKit = createKit({ now: () => new Date('2026-11-30T09:00:00Z') });
    await signInDemo(clockKit);
    const note = await clockKit.client.call('getNotebookNote', {
      params: { id: MOCK_IDS.demoNotebookDelivery },
    });
    const done = await clockKit.client.call('updateNotebookNote', {
      params: { id: note.id },
      body: { completed: true, expectedUpdatedAt: note.updatedAt },
    });
    expect(done.completed).toBe(true);
    expect(done.completedAt).not.toBeNull();
    const reminder = (await clockKit.client.call('listReminders')).items.find(
      (r) => r.notebookNoteId === note.id,
    );
    expect(reminder?.enabled).toBe(false);
    const undone = await clockKit.client.call('updateNotebookNote', {
      params: { id: note.id },
      body: { completed: false, expectedUpdatedAt: done.updatedAt },
    });
    expect(undone.completedAt).toBeNull();
    const resumed = (await clockKit.client.call('listReminders')).items.find(
      (r) => r.notebookNoteId === note.id,
    );
    expect(resumed?.enabled).toBe(true);
  });
});

describe('archive, restore and delete', () => {
  it('archives and restores, hiding and showing the note in the right view', async () => {
    const kit = await demo();
    const id = MOCK_IDS.demoNotebookShopping;
    const archived = await kit.client.call('archiveNotebookNote', { params: { id } });
    expect(archived.archivedAt).not.toBeNull();
    expect((await list(kit)).items.map((n) => n.id)).not.toContain(id);
    expect((await list(kit, { view: 'archived' })).items.map((n) => n.id)).toContain(id);
    const restored = await kit.client.call('restoreNotebookNote', { params: { id } });
    expect(restored.archivedAt).toBeNull();
    expect((await list(kit)).items.map((n) => n.id)).toContain(id);
    const summary = await kit.client.call('getNotebookSummary');
    expect(summary.archived).toBe(1);
  });

  it('archive pauses the linked reminder and restore resumes it while it is still in the future', async () => {
    const kit = createKit({ now: () => new Date('2026-11-30T09:00:00Z') });
    await signInDemo(kit);
    const id = MOCK_IDS.demoNotebookDelivery;
    const find = async () =>
      (await kit.client.call('listReminders')).items.find((r) => r.notebookNoteId === id);
    expect((await find())?.enabled).toBe(true);
    await kit.client.call('archiveNotebookNote', { params: { id } });
    expect((await find())?.enabled).toBe(false);
    await kit.client.call('restoreNotebookNote', { params: { id } });
    expect((await find())?.enabled).toBe(true);
  });

  it('a reminder that is already in the past stays off after restore', async () => {
    const kit = createKit({ now: () => new Date('2026-12-20T09:00:00Z') });
    await signInDemo(kit);
    const id = MOCK_IDS.demoNotebookDelivery;
    await kit.client.call('archiveNotebookNote', { params: { id } });
    await kit.client.call('restoreNotebookNote', { params: { id } });
    const reminder = (await kit.client.call('listReminders')).items.find(
      (r) => r.notebookNoteId === id,
    );
    expect(reminder?.enabled).toBe(false);
  });

  it('delete removes the note and its linked reminder', async () => {
    const kit = await demo();
    const id = MOCK_IDS.demoNotebookDelivery;
    await kit.client.call('deleteNotebookNote', { params: { id } });
    await expectApiError(kit.client.call('getNotebookNote', { params: { id } }), 'not_found', 404);
    const reminders = (await kit.client.call('listReminders')).items;
    expect(reminders.some((r) => r.notebookNoteId === id)).toBe(false);
  });
});

describe('linked reminders', () => {
  it('mirrors a note reminder as a once-only reminder with notebookNoteId, and keeps it in sync', async () => {
    const kit = createKit({ now: () => new Date('2026-11-30T09:00:00Z') });
    await signInDemo(kit);
    const note = await kit.client.call('createNotebookNote', {
      body: {
        type: 'checklist',
        title: 'Shop run',
        items: [{ id: uuid(NOTEBOOK_BASE + 800), text: 'Yarn', done: false, quantity: null }],
        reminder: { date: '2026-12-05', time: '17:30', timezone: 'Asia/Riyadh' },
      },
    });
    const find = async () =>
      (await kit.client.call('listReminders')).items.find((r) => r.notebookNoteId === note.id);
    const mirrored = await find();
    expect(mirrored).toMatchObject({
      repeat: 'once',
      patternId: null,
      title: 'Shop run',
      date: '2026-12-05',
      time: '17:30',
      timezone: 'Asia/Riyadh',
      enabled: true,
    });

    const moved = await kit.client.call('updateNotebookNote', {
      params: { id: note.id },
      body: {
        title: 'Shop run (moved)',
        reminder: { date: '2026-12-06', time: '10:00', timezone: 'Asia/Riyadh' },
        expectedUpdatedAt: note.updatedAt,
      },
    });
    expect(await find()).toMatchObject({
      date: '2026-12-06',
      time: '10:00',
      title: 'Shop run (moved)',
    });

    await kit.client.call('updateNotebookNote', {
      params: { id: note.id },
      body: { reminder: null, expectedUpdatedAt: moved.updatedAt },
    });
    expect(await find()).toBeUndefined();
  });

  it('answers 409 conflict when a linked reminder is changed or deleted directly', async () => {
    const kit = await demo();
    const reminder = (await kit.client.call('listReminders')).items.find(
      (r) => r.notebookNoteId === MOCK_IDS.demoNotebookDelivery,
    );
    expect(reminder).toBeDefined();
    if (!reminder) return;
    const token = kit.client.tokens.get()?.accessToken ?? null;
    const patch = await raw(kit, 'updateReminder', {
      params: { id: reminder.id },
      body: {
        patternId: null,
        title: 'x',
        time: '10:00',
        repeat: 'once',
        weekdays: [],
        date: '2027-01-01',
        timezone: 'Asia/Riyadh',
        enabled: true,
      },
      accessToken: token,
    });
    expect(patch.status).toBe(409);
    expect(errorCode(patch)).toBe('conflict');
    const del = await raw(kit, 'deleteReminder', {
      params: { id: reminder.id },
      accessToken: token,
    });
    expect(del.status).toBe(409);
    expect((await kit.client.call('listReminders')).items.some((r) => r.id === reminder.id)).toBe(
      true,
    );
  });

  it('rejects notebookNoteId in a reminder request', async () => {
    const kit = await demo();
    const res = await raw(kit, 'createReminder', {
      body: {
        patternId: null,
        title: 'x',
        time: '10:00',
        repeat: 'daily',
        weekdays: [],
        date: null,
        timezone: 'Asia/Riyadh',
        enabled: true,
        notebookNoteId: MOCK_IDS.demoNotebookDelivery,
      },
      accessToken: kit.client.tokens.get()?.accessToken ?? null,
    });
    expect(res.status).toBe(400);
  });
});

describe('ownership and isolation', () => {
  it('another reader sees none of the demo notes and gets 404 for every id operation', async () => {
    const kit = await demo();
    const id = MOCK_IDS.demoNotebookDelivery;
    const before = await kit.client.call('getNotebookNote', { params: { id } });
    await registerReader(kit);
    expect((await list(kit)).items).toHaveLength(0);
    expect(await titles(kit, { q: 'سارة' })).toEqual([]);
    const token = kit.client.tokens.get()?.accessToken ?? null;
    for (const [op, init] of [
      ['getNotebookNote', {}],
      ['updateNotebookNote', { body: { pinned: false, expectedUpdatedAt: before.updatedAt } }],
      ['archiveNotebookNote', {}],
      ['restoreNotebookNote', {}],
      ['deleteNotebookNote', {}],
    ] as const) {
      const res = await raw(kit, op, { params: { id }, accessToken: token, ...init });
      expect(res.status, op).toBe(404);
    }
    const summary = await kit.client.call('getNotebookSummary');
    expect(summary.active).toBe(0);
    // Nothing of the demo reader's data changed.
    expect(kit.db.notebookNotes.find((n) => n.id === id)?.updatedAt).toBe(before.updatedAt);
    expect(kit.db.reminders.some((r) => r.notebookNoteId === id)).toBe(true);
  });

  it('requires sign-in', async () => {
    const kit = createKit();
    const res = await raw(kit, 'listNotebookNotes');
    expect(res.status).toBe(401);
  });

  it('deleting the account removes the reader notes and linked reminders', async () => {
    const kit = await demo();
    expect(kit.db.notebookNotes.some((n) => n.userId === MOCK_IDS.demoUser)).toBe(true);
    await kit.client.call('deleteMe');
    expect(kit.db.notebookNotes.some((n) => n.userId === MOCK_IDS.demoUser)).toBe(false);
    expect(kit.db.reminders.some((r) => r.notebookNoteId)).toBe(false);
  });
});
