import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { call, loginAdmin, registerReader, seed, type Session } from './helpers.ts';

interface Note {
  id: string;
  type: string;
  title: string;
  body: string;
  items: { id: string; text: string; done: boolean; quantity: string | null }[];
  customerName: string | null;
  category: string;
  color: string;
  pinned: boolean;
  dueDate: string | null;
  reminder: { date: string; time: string; timezone: string } | null;
  completed: boolean;
  completedAt: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}
interface Page {
  items: Note[];
  total: number;
  hasMore: boolean;
}
interface Err {
  error: { code: string; details?: { path: string; message: string }[] };
}

const uid = () => {
  const hex = crypto.randomUUID().replaceAll('-', '');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-7${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20)}`;
};

let a: Session;
let b: Session;
beforeEach(async () => {
  a = await registerReader();
  b = await registerReader();
});

const create = (s: Session, json: Record<string, unknown>) =>
  call<Note>('/me/notebook/notes', { method: 'POST', token: s.token, json });
const patch = (s: Session, id: string, json: Record<string, unknown>) =>
  call<Note & Err>(`/me/notebook/notes/${id}`, { method: 'PATCH', token: s.token, json });
const get = (s: Session, id: string) => call<Note>(`/me/notebook/notes/${id}`, { token: s.token });
const list = (s: Session, query = '') =>
  call<Page>(`/me/notebook/notes${query}`, { token: s.token });
const FUTURE = '2099-01-01';

describe('notebook: basics', () => {
  it('creates a plain note with defaults and reads it back', async () => {
    const res = await create(a, { title: 'Order for Sara', body: 'Red bunny, size M' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      type: 'note',
      category: 'general',
      color: 'default',
      pinned: false,
      completed: false,
      items: [],
      reminder: null,
      archivedAt: null,
    });
    const read = await get(a, res.body.id);
    expect(read.status).toBe(200);
    expect(read.body.title).toBe('Order for Sara');
  });

  it('keeps checklist items in order and supports shopping quantities', async () => {
    const items = ['Yarn', 'Hook', 'Eyes'].map((text, i) => ({
      id: uid(),
      text,
      done: i === 1,
      quantity: i === 0 ? '2 skeins' : null,
    }));
    const res = await create(a, { type: 'shopping', title: 'Shop', items });
    expect(res.status).toBe(201);
    expect(res.body.items.map((i) => i.text)).toEqual(['Yarn', 'Hook', 'Eyes']);
    expect(res.body.items[0]?.quantity).toBe('2 skeins');
    const reordered = await patch(a, res.body.id, {
      expectedUpdatedAt: res.body.updatedAt,
      items: [...items].reverse(),
    });
    expect(reordered.body.items.map((i) => i.text)).toEqual(['Eyes', 'Hook', 'Yarn']);
  });

  it('enforces the cross-field rules on create and on the merged note when patching', async () => {
    const empty = await call<Err>('/me/notebook/notes', {
      method: 'POST',
      token: a.token,
      json: {},
    });
    expect(empty.status).toBe(400);
    expect(empty.body.error.details?.[0]?.path).toBe('title');
    const note = await create(a, { title: 'Plain' });
    const bad = await patch(a, note.body.id, {
      expectedUpdatedAt: note.body.updatedAt,
      items: [{ id: uid(), text: 'x', done: false, quantity: null }],
    });
    expect(bad.status).toBe(400);
    expect(bad.body.error.details?.some((d) => d.path === 'items')).toBe(true);
    // nothing was changed by the refused update
    expect((await get(a, note.body.id)).body.updatedAt).toBe(note.body.updatedAt);
    const customer = await create(a, { type: 'note', title: 'x', customerName: 'Sara' });
    expect(customer.status).toBe(400);
    expect((await create(a, { type: 'delivery', title: 'x', customerName: 'Sara' })).status).toBe(
      201,
    );
  });

  it('rejects oversize and unknown fields', async () => {
    expect((await create(a, { title: 'x'.repeat(121) })).status).toBe(400);
    expect((await create(a, { title: 'x', body: 'y'.repeat(10_001) })).status).toBe(400);
    expect((await create(a, { title: 'x', surprise: true })).status).toBe(400);
    const many = Array.from({ length: 101 }, () => ({
      id: uid(),
      text: 't',
      done: false,
      quantity: null,
    }));
    expect((await create(a, { type: 'checklist', title: 'x', items: many })).status).toBe(400);
  });
});

describe('notebook: idempotent create and optimistic concurrency', () => {
  it('replaying the same client id returns 200 with the stored note and creates no duplicate', async () => {
    const id = uid();
    const first = await create(a, { id, title: 'Offline note' });
    expect(first.status).toBe(201);
    const replay = await create(a, { id, title: 'Different text must not overwrite' });
    expect(replay.status).toBe(200);
    expect(replay.body.title).toBe('Offline note');
    expect((await list(a)).body.total).toBe(1);
  });

  it('refuses a client id that already belongs to someone else without revealing the note', async () => {
    const id = uid();
    await create(a, { id, title: 'Mine' });
    const clash = await call<Err>('/me/notebook/notes', {
      method: 'POST',
      token: b.token,
      json: { id, title: 'Theirs' },
    });
    expect(clash.status).toBe(409);
    expect(JSON.stringify(clash.body)).not.toContain('Mine');
    expect((await get(a, id)).body.title).toBe('Mine');
  });

  it('answers 409 revision_conflict with the current updatedAt when the editor is stale', async () => {
    const note = await create(a, { title: 'v1' });
    const win = await patch(a, note.body.id, {
      expectedUpdatedAt: note.body.updatedAt,
      title: 'v2',
    });
    expect(win.status).toBe(200);
    expect(win.body.updatedAt).not.toBe(note.body.updatedAt);
    const stale = await patch(a, note.body.id, {
      expectedUpdatedAt: note.body.updatedAt,
      title: 'lost',
    });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe('revision_conflict');
    expect(stale.body.error.details?.[0]?.message).toBe(win.body.updatedAt);
    expect((await get(a, note.body.id)).body.title).toBe('v2');
  });

  it('lets exactly one of several simultaneous updates win and changes nothing for the others', async () => {
    const note = await create(a, {
      type: 'checklist',
      title: 'Race',
      items: [{ id: uid(), text: 'base', done: false, quantity: null }],
    });
    const attempts = await Promise.all(
      ['A', 'B', 'C', 'D'].map((t) =>
        patch(a, note.body.id, {
          expectedUpdatedAt: note.body.updatedAt,
          title: `title-${t}`,
          items: [{ id: uid(), text: `item-${t}`, done: false, quantity: null }],
        }),
      ),
    );
    expect(attempts.filter((r) => r.status === 200)).toHaveLength(1);
    expect(attempts.filter((r) => r.status === 409)).toHaveLength(3);
    const stored = (await get(a, note.body.id)).body;
    const winner = attempts.find((r) => r.status === 200)?.body;
    expect(stored.title).toBe(winner?.title);
    expect(stored.items).toHaveLength(1); // never a mix of two writers' items
    expect(stored.items[0]?.text).toBe(winner?.items[0]?.text);
  });

  it('pin, complete, check an item, set a due date: all through partial updates', async () => {
    const itemId = uid();
    const note = await create(a, {
      type: 'checklist',
      title: 'Do',
      items: [{ id: itemId, text: 'one', done: false, quantity: null }],
    });
    const step1 = await patch(a, note.body.id, {
      expectedUpdatedAt: note.body.updatedAt,
      pinned: true,
      dueDate: FUTURE,
    });
    expect(step1.body).toMatchObject({ pinned: true, dueDate: FUTURE });
    const step2 = await patch(a, note.body.id, {
      expectedUpdatedAt: step1.body.updatedAt,
      items: [{ id: itemId, text: 'one', done: true, quantity: null }],
      completed: true,
    });
    expect(step2.body.items[0]?.done).toBe(true);
    expect(step2.body.completed).toBe(true);
    expect(step2.body.completedAt).not.toBeNull();
    const step3 = await patch(a, note.body.id, {
      expectedUpdatedAt: step2.body.updatedAt,
      completed: false,
    });
    expect(step3.body.completedAt).toBeNull();
  });
});

describe('notebook: privacy and isolation', () => {
  it('another reader cannot list, read, change, archive, restore or delete my notes (404, nothing changes)', async () => {
    const mine = await create(a, { title: 'Secret customer list', body: 'Fatima 0555' });
    expect((await get(b, mine.body.id)).status).toBe(404);
    expect(
      (await patch(b, mine.body.id, { expectedUpdatedAt: mine.body.updatedAt, title: 'pwned' }))
        .status,
    ).toBe(404);
    for (const action of ['archive', 'restore']) {
      expect(
        (
          await call(`/me/notebook/notes/${mine.body.id}/${action}`, {
            method: 'POST',
            token: b.token,
          })
        ).status,
      ).toBe(404);
    }
    expect(
      (await call(`/me/notebook/notes/${mine.body.id}`, { method: 'DELETE', token: b.token }))
        .status,
    ).toBe(404);
    expect((await list(b)).body.total).toBe(0);
    expect((await list(b, '?q=Fatima')).body.total).toBe(0); // search never crosses users
    const after = (await get(a, mine.body.id)).body;
    expect(after.title).toBe('Secret customer list');
    expect(after.archivedAt).toBeNull();
  });

  it('requires a signed-in reader', async () => {
    expect((await call('/me/notebook/notes')).status).toBe(401);
    expect((await call('/me/notebook/summary')).status).toBe(401);
  });

  it('is unreachable from any administrator route and invisible in admin user data', async () => {
    await seed();
    const owner = await loginAdmin('owner@example.test');
    const mine = await create(a, { title: 'Private body text' });
    expect((await call(`/me/notebook/notes/${mine.body.id}`, { cookie: owner })).status).toBe(401);
    const users = await call('/admin/users', { cookie: owner });
    expect(JSON.stringify(users.body)).not.toMatch(/Private body text|notebook/i);
    const analytics = await env.DB.prepare('select count(*) n from analytics_events').first<{
      n: number;
    }>();
    expect(analytics?.n).toBe(0);
  });
});

describe('notebook: list, filters, search and summary', () => {
  it('puts pinned notes first, then orders by the chosen sort, and paginates', async () => {
    const plain = await create(a, { title: 'plain' });
    const due = await create(a, { title: 'due soon', dueDate: '2099-02-01' });
    const later = await create(a, { title: 'due later', dueDate: '2099-03-01' });
    const pinned = await create(a, { title: 'pinned', pinned: true });
    expect((await list(a)).body.items[0]?.id).toBe(pinned.body.id);
    const byDue = (await list(a, '?sort=due')).body.items.map((n) => n.title);
    expect(byDue).toEqual(['pinned', 'due soon', 'due later', 'plain']);
    const paged = await list(a, '?pageSize=2');
    expect(paged.body).toMatchObject({ total: 4, hasMore: true });
    expect(paged.body.items).toHaveLength(2);
    expect([plain, due, later].length).toBe(3);
  });

  it('filters by category, type, completed, pinned and view', async () => {
    const o = await create(a, { title: 'order', category: 'orders' });
    await create(a, {
      title: 'tools',
      category: 'tools',
      type: 'checklist',
      items: [{ id: uid(), text: 'hook', done: false, quantity: null }],
    });
    const done = await create(a, { title: 'done', completed: true });
    await create(a, { title: 'pin', pinned: true });
    await call(`/me/notebook/notes/${o.body.id}/archive`, { method: 'POST', token: a.token });
    expect((await list(a, '?category=tools')).body.items.map((n) => n.title)).toEqual(['tools']);
    expect((await list(a, '?type=checklist')).body.total).toBe(1);
    expect((await list(a, '?completed=true')).body.items[0]?.id).toBe(done.body.id);
    expect((await list(a, '?pinned=true')).body.total).toBe(1);
    expect((await list(a)).body.total).toBe(3); // archived hidden by default
    expect((await list(a, '?view=archived')).body.items.map((n) => n.title)).toEqual(['order']);
  });

  it('searches title, body, items and customer name with Arabic normalisation, and treats % and _ literally', async () => {
    await create(a, { title: 'أرنب', body: 'خيط قطني' });
    await create(a, { title: 'Delivery', type: 'delivery', customerName: 'Fatima Ali' });
    await create(a, {
      title: 'Shop',
      type: 'shopping',
      items: [{ id: uid(), text: 'Safety EYES', done: false, quantity: null }],
    });
    await create(a, { title: '100% cotton_yarn' });
    expect((await list(a, `?q=${encodeURIComponent('ارنب')}`)).body.total).toBe(1); // alef variants
    expect((await list(a, `?q=${encodeURIComponent('قُطنِي')}`)).body.total).toBe(1); // diacritics
    expect((await list(a, '?q=fatima')).body.total).toBe(1);
    expect((await list(a, '?q=eyes')).body.total).toBe(1);
    expect((await list(a, `?q=${encodeURIComponent('100%')}`)).body.total).toBe(1);
    expect((await list(a, `?q=${encodeURIComponent('%')}`)).body.total).toBe(1); // not a wildcard
    expect((await list(a, `?q=${encodeURIComponent('_')}`)).body.total).toBe(1);
    expect((await list(a, '?q=nothing-matches')).body.total).toBe(0);
  });

  it('summarises active, archived, pinned, completed and per-category counts for the reader only', async () => {
    const n1 = await create(a, { title: 'a', category: 'orders', pinned: true });
    await create(a, { title: 'b', category: 'orders', completed: true });
    await create(a, { title: 'c', category: 'ideas' });
    await call(`/me/notebook/notes/${n1.body.id}/archive`, { method: 'POST', token: a.token });
    await create(b, { title: 'someone else' });
    const s = await call<{
      active: number;
      archived: number;
      pinned: number;
      completed: number;
      byCategory: Record<string, number>;
    }>('/me/notebook/summary', { token: a.token });
    expect(s.body).toEqual({
      active: 2,
      archived: 1,
      pinned: 0,
      completed: 1,
      byCategory: { general: 0, orders: 1, deliveries: 0, shopping: 0, tools: 0, ideas: 1 },
    });
  });
});

describe('notebook: reminders mirror into the one reminder system', () => {
  const reminder = { date: FUTURE, time: '09:30', timezone: 'Asia/Riyadh' };
  const reminders = (s: Session) =>
    call<{
      items: {
        id: string;
        title: string;
        enabled: boolean;
        repeat: string;
        patternId: string | null;
        notebookNoteId?: string;
      }[];
    }>('/me/reminders', { token: s.token });

  it('creates, updates and removes the linked reminder with the note', async () => {
    const note = await create(a, { title: 'Deliver the bunny', reminder });
    let r = (await reminders(a)).body.items;
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({
      title: 'Deliver the bunny',
      repeat: 'once',
      patternId: null,
      enabled: true,
      notebookNoteId: note.body.id,
    });
    const changed = await patch(a, note.body.id, {
      expectedUpdatedAt: note.body.updatedAt,
      title: 'Deliver the bunny today',
      reminder: { ...reminder, time: '10:00' },
    });
    r = (await reminders(a)).body.items;
    expect(r).toHaveLength(1); // updated in place, not duplicated
    expect(r[0]?.title).toBe('Deliver the bunny today');
    const cleared = await patch(a, note.body.id, {
      expectedUpdatedAt: changed.body.updatedAt,
      reminder: null,
    });
    expect((await reminders(a)).body.items).toHaveLength(0);
    expect(cleared.body.reminder).toBeNull();
  });

  it('pauses on archive, resumes on restore, disables on completion, and is deleted with the note', async () => {
    const note = await create(a, { title: 'R', reminder });
    await call(`/me/notebook/notes/${note.body.id}/archive`, { method: 'POST', token: a.token });
    expect((await reminders(a)).body.items[0]?.enabled).toBe(false);
    const restored = await call<Note>(`/me/notebook/notes/${note.body.id}/restore`, {
      method: 'POST',
      token: a.token,
    });
    expect((await reminders(a)).body.items[0]?.enabled).toBe(true);
    await patch(a, note.body.id, { expectedUpdatedAt: restored.body.updatedAt, completed: true });
    expect((await reminders(a)).body.items[0]?.enabled).toBe(false);
    expect(
      (await call(`/me/notebook/notes/${note.body.id}`, { method: 'DELETE', token: a.token }))
        .status,
    ).toBe(200);
    expect((await reminders(a)).body.items).toHaveLength(0);
  });

  it('does not resume a reminder that is already in the past', async () => {
    const note = await create(a, {
      title: 'Old',
      reminder: { date: '2000-01-01', time: '08:00', timezone: 'Asia/Riyadh' },
    });
    expect((await reminders(a)).body.items[0]?.enabled).toBe(false); // created in the past: never enabled
    await call(`/me/notebook/notes/${note.body.id}/archive`, { method: 'POST', token: a.token });
    await call(`/me/notebook/notes/${note.body.id}/restore`, { method: 'POST', token: a.token });
    expect((await reminders(a)).body.items[0]?.enabled).toBe(false);
  });

  it('answers 409 when a client edits or deletes a linked reminder directly', async () => {
    const note = await create(a, { title: 'Linked', reminder });
    const id = note.body.id;
    const body = {
      patternId: null,
      title: 'hack',
      time: '11:00',
      repeat: 'daily',
      weekdays: [],
      date: null,
      timezone: 'UTC',
      enabled: true,
    };
    expect(
      (await call(`/me/reminders/${id}`, { method: 'PUT', token: a.token, json: body })).status,
    ).toBe(409);
    expect((await call(`/me/reminders/${id}`, { method: 'DELETE', token: a.token })).status).toBe(
      409,
    );
    expect((await reminders(a)).body.items).toHaveLength(1);
  });

  it('keeps one reader’s reminders invisible to another', async () => {
    await create(a, { title: 'mine', reminder });
    expect((await reminders(b)).body.items).toHaveLength(0);
  });
});

describe('notebook: account deletion and independence from pattern annotations', () => {
  it('removes every note, item and linked reminder with the account, and nobody else’s', async () => {
    await create(a, {
      type: 'checklist',
      title: 'gone',
      items: [{ id: uid(), text: 'x', done: false, quantity: null }],
      reminder: { date: FUTURE, time: '09:00', timezone: 'UTC' },
    });
    await create(b, { title: 'stays' });
    const count = async (table: string) =>
      (await env.DB.prepare(`select count(*) n from ${table}`).first<{ n: number }>())?.n;
    expect(await count('notebook_notes')).toBe(2);
    expect((await call('/me', { method: 'DELETE', token: a.token })).status).toBe(200);
    expect(await count('notebook_notes')).toBe(1);
    expect(await count('notebook_items')).toBe(0);
    expect(await count('reminders')).toBe(0);
    expect((await list(b)).body.items[0]?.title).toBe('stays');
    expect((await env.DB.prepare('pragma foreign_key_check').all()).results).toEqual([]);
  });

  it('is separate from pattern notes: no pattern reference, own tables', async () => {
    const note = await create(a, { title: 'standalone' });
    expect(Object.keys(note.body)).not.toContain('patternId');
    expect(
      (await env.DB.prepare('select count(*) n from sticky_notes').first<{ n: number }>())?.n,
    ).toBe(0);
  });
});
