import { describe, expect, it } from 'vitest';
import { ApiClientError } from '@amigurumi/api-client';
import type { NotebookNote } from '@amigurumi/contracts';
import { emptyFields, newItem, type NoteChanges, type NoteFields } from './model.ts';
import { createNoteSync, type NotebookWriteApi } from './noteSync.ts';

const ID = '0190a000-0000-7000-8000-000000000a01';
const STAMP_1 = '2026-12-01T10:00:00.000Z';

function note(overrides: Partial<NotebookNote> = {}): NotebookNote {
  return {
    id: ID,
    ...emptyFields('shopping'),
    title: 'Shopping',
    items: [
      { id: '0190a000-0000-7000-8000-000000000b01', text: 'Yarn', done: false, quantity: null },
      { id: '0190a000-0000-7000-8000-000000000b02', text: 'Eyes', done: false, quantity: '8 mm' },
    ],
    completedAt: null,
    archivedAt: null,
    createdAt: STAMP_1,
    updatedAt: STAMP_1,
    ...overrides,
  };
}

const networkError = () => new ApiClientError({ code: 'network', status: 0 });
const refusal = (code: 'validation_failed' | 'not_found' | 'revision_conflict', message?: string) =>
  new ApiClientError({
    code,
    status: code === 'not_found' ? 404 : code === 'revision_conflict' ? 409 : 400,
    ...(message ? { details: [{ path: 'expectedUpdatedAt', message }] } : {}),
  });

/** Runs a step as a promise: a throw becomes a rejection, like a failed request. */
function attempt<T>(step: () => T): Promise<T> {
  return new Promise((resolve, reject) => {
    try {
      resolve(step());
    } catch (error) {
      reject(error instanceof Error ? error : new Error(String(error)));
    }
  });
}

/** A fake server: one stored note, a scripted list of failures, and a log of every request. */
function fakeApi(initial: NotebookNote | null = note()) {
  const state = {
    stored: initial,
    failures: [] as Error[],
    log: [] as { op: string; id: string; changes?: NoteChanges; expected?: string }[],
    tick: 0,
    gate: null as Promise<void> | null,
  };
  const stamp = () => {
    state.tick += 1;
    return `2026-12-01T10:00:0${state.tick}.000Z`;
  };
  const maybeFail = () => {
    const failure = state.failures.shift();
    if (failure) throw failure;
  };
  const api: NotebookWriteApi = {
    async create(input) {
      state.log.push({ op: 'create', id: input.id });
      if (state.gate) await state.gate;
      maybeFail();
      // Replaying an existing id answers with the stored note (the client treats 200 and 201 alike).
      if (state.stored?.id === input.id) return state.stored;
      state.stored = {
        ...note(),
        ...input,
        completedAt: null,
        archivedAt: null,
        createdAt: stamp(),
        updatedAt: stamp(),
      };
      return state.stored;
    },
    async update(id, changes, expected) {
      state.log.push({ op: 'update', id, changes, expected });
      if (state.gate) await state.gate;
      maybeFail();
      if (!state.stored) throw refusal('not_found');
      if (state.stored.updatedAt !== expected) {
        throw refusal('revision_conflict', `Current updatedAt is ${state.stored.updatedAt}`);
      }
      state.stored = { ...state.stored, ...changes, updatedAt: stamp() };
      return state.stored;
    },
    get: (id) =>
      attempt(() => {
        state.log.push({ op: 'get', id });
        if (!state.stored) throw refusal('not_found');
        return state.stored;
      }),
    archive: (id) =>
      attempt(() => {
        state.log.push({ op: 'archive', id });
        maybeFail();
        if (!state.stored) throw refusal('not_found');
        state.stored = { ...state.stored, archivedAt: stamp(), updatedAt: stamp() };
        return state.stored;
      }),
    restore: (id) =>
      attempt(() => {
        state.log.push({ op: 'restore', id });
        if (!state.stored) throw refusal('not_found');
        state.stored = { ...state.stored, archivedAt: null, updatedAt: stamp() };
        return state.stored;
      }),
    remove: (id) =>
      attempt(() => {
        state.log.push({ op: 'remove', id });
        maybeFail();
        if (!state.stored) throw refusal('not_found');
        state.stored = null;
      }),
  };
  return { api, state };
}

function setup(initial: NotebookNote | null = note()) {
  const fake = fakeApi(initial);
  const written: number[] = [];
  const sync = createNoteSync({
    api: () => fake.api,
    queue: { baseDelayMs: 60_000 },
    onWritten: () => written.push(1),
  });
  if (initial) sync.ingest([initial]);
  return { ...fake, sync, written };
}

const toggled = (n: NotebookNote, index: number) =>
  n.items.map((item, i) => (i === index ? { ...item, done: !item.done } : item));

describe('optimistic writes', () => {
  it('shows a change at once and sends it as a partial PATCH guarded by expectedUpdatedAt', async () => {
    const { sync, state, written } = setup();
    const before = sync.view(ID)?.note;
    if (!before) throw new Error('missing note');

    const pending = sync.patchNote(ID, { items: toggled(before, 0) });
    expect(sync.view(ID)?.note.items[0]?.done).toBe(true);
    expect(sync.view(ID)?.status).toBe('saving');

    const result = await pending;
    expect(result.ok).toBe(true);
    expect(state.log).toEqual([
      { op: 'update', id: ID, changes: { items: toggled(before, 0) }, expected: STAMP_1 },
    ]);
    expect(sync.view(ID)?.status).toBe('synced');
    expect(sync.view(ID)?.note.updatedAt).not.toBe(STAMP_1);
    expect(written).toHaveLength(1);
  });

  it('keeps the screen right while the request is in flight (no flicker back to the old value)', async () => {
    const { sync, state } = setup();
    let open: () => void = () => undefined;
    state.gate = new Promise<void>((resolve) => {
      open = resolve;
    });
    const pending = sync.patchNote(ID, { pinned: true });
    await Promise.resolve();
    await Promise.resolve();
    expect(state.log).toHaveLength(1);
    expect(sync.view(ID)?.note.pinned).toBe(true);
    open();
    await pending;
    expect(sync.view(ID)?.note.pinned).toBe(true);
  });

  it('coalesces edits made before the first request starts into one request', async () => {
    const { sync, state } = setup();
    await Promise.all([
      sync.patchNote(ID, { pinned: true }),
      sync.patchNote(ID, { title: 'Renamed' }),
    ]);
    expect(state.log).toHaveLength(1);
    expect(state.stored).toMatchObject({ pinned: true, title: 'Renamed' });
  });

  it('serialises edits of one note: an edit made in flight is sent after the answer, with its updatedAt', async () => {
    const { sync, state } = setup();
    let open: () => void = () => undefined;
    state.gate = new Promise<void>((resolve) => {
      open = resolve;
    });
    const first = sync.patchNote(ID, { pinned: true });
    await Promise.resolve();
    await Promise.resolve();
    const second = sync.patchNote(ID, { title: 'Renamed' });
    open();
    await Promise.all([first, second]);
    expect(state.log).toHaveLength(2);
    expect(state.log[0]?.expected).toBe(STAMP_1);
    expect(state.log[1]?.expected).not.toBe(STAMP_1);
    expect(state.stored).toMatchObject({ pinned: true, title: 'Renamed' });
    expect(sync.view(ID)?.status).toBe('synced');
  });

  it('sends nothing when a change is undone before it was sent', async () => {
    const { sync, state } = setup();
    const result = await sync.patchNote(ID, { pinned: false });
    expect(result.ok).toBe(true);
    expect(state.log).toHaveLength(0);
  });

  it('rolls a refused change back (400) and says so', async () => {
    const { sync, state } = setup();
    state.failures.push(refusal('validation_failed'));
    const result = await sync.patchNote(ID, { title: 'x'.repeat(5) });
    expect(result).toMatchObject({ ok: false, kind: 'failed' });
    expect(sync.view(ID)?.note.title).toBe('Shopping');
    expect(sync.view(ID)?.status).toBe('synced');
  });

  it('drops a note the server no longer has (404)', async () => {
    const { sync, state } = setup();
    state.stored = null;
    const result = await sync.patchNote(ID, { pinned: true });
    expect(result).toMatchObject({ ok: false, kind: 'gone' });
    expect(sync.view(ID)).toBeUndefined();
  });
});

describe('offline writes', () => {
  it('keeps a failed write visible as not saved yet and retries it from the queue', async () => {
    const { sync, state } = setup();
    state.failures.push(networkError());
    const result = await sync.patchNote(ID, { pinned: true });
    expect(result).toMatchObject({ ok: false, kind: 'queued' });
    expect(sync.view(ID)).toMatchObject({ status: 'unsaved' });
    expect(sync.view(ID)?.note.pinned).toBe(true);
    expect(sync.unsavedCount.value).toBe(1);
    expect(sync.waiting.value).toBe(1);

    const waitingAfterRetry = await sync.retryAll();
    expect(waitingAfterRetry).toBe(0);
    expect(sync.view(ID)?.status).toBe('synced');
    expect(state.stored?.pinned).toBe(true);
    // The retry used the same base version, so a lost answer can never cause a false conflict.
    expect(state.log.filter((l) => l.op === 'update').map((l) => l.expected)).toEqual([
      STAMP_1,
      STAMP_1,
    ]);
  });

  it('merges further edits into the waiting write (latest intent wins) and sends one request', async () => {
    const { sync, state } = setup();
    state.failures.push(networkError());
    await sync.patchNote(ID, { pinned: true });
    state.failures.push(networkError());
    await sync.patchNote(ID, { title: 'Second' });
    expect(sync.waiting.value).toBe(1);
    await sync.retryAll();
    expect(state.stored).toMatchObject({ pinned: true, title: 'Second' });
  });

  it('keeps retrying while the network is still down and never drops the change', async () => {
    const { sync, state } = setup();
    state.failures.push(networkError(), networkError());
    await sync.patchNote(ID, { pinned: true });
    expect(await sync.retryAll()).toBe(1);
    expect(sync.view(ID)?.status).toBe('unsaved');
    expect(await sync.retryAll()).toBe(0);
    expect(state.stored?.pinned).toBe(true);
  });

  it('shows a note created offline in the unconfirmed list and creates it once with the same id', async () => {
    const { sync, state } = setup(null);
    state.failures.push(networkError());
    const { id, result } = sync.createNote({ ...emptyFields('note'), title: 'Offline note' });
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u);
    expect(await result).toMatchObject({ ok: false, kind: 'queued' });
    expect(sync.unconfirmed.value.map((v) => v.note.title)).toEqual(['Offline note']);
    expect(sync.view(id)).toMatchObject({ status: 'unsaved', isNew: true });

    await sync.retryAll();
    expect(sync.unconfirmed.value).toHaveLength(0);
    expect(sync.view(id)).toMatchObject({ status: 'synced', isNew: false });
    expect(state.log.filter((l) => l.op === 'create').map((l) => l.id)).toEqual([id, id]);
    expect(state.stored?.id).toBe(id);
  });

  it('treats an idempotent replay (the server already has the id) as success, without a duplicate', async () => {
    const { sync, state } = setup(null);
    // The server stored the note but the answer was lost: the next create with that id is a replay.
    const { id, result } = sync.createNote({ ...emptyFields('note'), title: 'Replayed' });
    await result;
    expect(state.stored?.id).toBe(id);
    sync.clear();
    sync.ingest([]);
    const again = sync.createNote({ ...emptyFields('note'), title: 'Replayed' }, id);
    expect(await again.result).toMatchObject({ ok: true });
    expect(sync.view(id)?.status).toBe('synced');
  });

  it('applies edits made to a note while its creation is in flight', async () => {
    const { sync, state } = setup(null);
    let open: () => void = () => undefined;
    state.gate = new Promise<void>((resolve) => {
      open = resolve;
    });
    const { id, result } = sync.createNote({ ...emptyFields('note'), title: 'First' });
    await Promise.resolve();
    await Promise.resolve();
    const edit = sync.patchNote(id, { title: 'Edited meanwhile' });
    expect(sync.view(id)?.note.title).toBe('Edited meanwhile');
    open();
    await Promise.all([result, edit]);
    expect(state.stored?.title).toBe('Edited meanwhile');
    expect(sync.view(id)?.status).toBe('synced');
  });

  it('can delete a note the server never confirmed, even offline', async () => {
    const { sync, state } = setup(null);
    state.failures.push(networkError(), networkError());
    const { id, result } = sync.createNote({ ...emptyFields('note'), title: 'Never sent' });
    await result;
    const removed = await sync.remove(id);
    expect(removed.ok).toBe(true);
    expect(sync.view(id)).toBeUndefined();
    expect(sync.isDeleted(id)).toBe(true);
  });
});

describe('revision conflicts', () => {
  async function conflicted() {
    const ctx = setup();
    // Someone else changed the note on the server.
    ctx.state.stored = note({ updatedAt: '2026-12-01T11:00:00.000Z', title: 'Theirs' });
    const result = await ctx.sync.patchNote(ID, { pinned: true });
    return { ...ctx, result };
  }

  it('stops, reads the current updatedAt from details[0].message and waits for a choice', async () => {
    const { sync, result } = await conflicted();
    expect(result).toEqual({
      ok: false,
      kind: 'conflict',
      currentUpdatedAt: '2026-12-01T11:00:00.000Z',
    });
    expect(sync.view(ID)).toMatchObject({ status: 'conflict' });
    expect(sync.view(ID)?.note.pinned).toBe(true);
    expect(sync.unsavedCount.value).toBe(1);
  });

  it('"keep mine" resends only my changes against the current version', async () => {
    const { sync, state } = await conflicted();
    const result = await sync.resolveConflict(ID, 'mine');
    expect(result.ok).toBe(true);
    const last = state.log.at(-1);
    expect(last).toMatchObject({
      op: 'update',
      changes: { pinned: true },
      expected: '2026-12-01T11:00:00.000Z',
    });
    // Their other change (the title) is kept: the PATCH was partial.
    expect(state.stored).toMatchObject({ pinned: true, title: 'Theirs' });
    expect(sync.view(ID)?.status).toBe('synced');
  });

  it('"load the latest" drops my changes and shows the server version', async () => {
    const { sync, state } = await conflicted();
    const result = await sync.resolveConflict(ID, 'theirs');
    expect(result).toMatchObject({ ok: true });
    expect(sync.view(ID)?.note).toMatchObject({ title: 'Theirs', pinned: false });
    expect(sync.view(ID)?.status).toBe('synced');
    expect(state.log.filter((l) => l.op === 'update')).toHaveLength(1);
  });
});

describe('archive, restore and delete', () => {
  it('flushes waiting changes first, then archives and restores with the server answer', async () => {
    const { sync, state } = setup();
    await sync.patchNote(ID, { pinned: true });
    const archived = await sync.archive(ID);
    expect(archived.ok).toBe(true);
    expect(sync.view(ID)?.note.archivedAt).not.toBeNull();
    const restored = await sync.restore(ID);
    expect(restored.ok).toBe(true);
    expect(sync.view(ID)?.note.archivedAt).toBeNull();
    expect(state.log.map((l) => l.op)).toEqual(['update', 'archive', 'restore']);
  });

  it('does not archive while changes cannot be saved (offline)', async () => {
    const { sync, state } = setup();
    state.failures.push(networkError());
    await sync.patchNote(ID, { pinned: true });
    state.failures.push(networkError());
    const archived = await sync.archive(ID);
    expect(archived).toMatchObject({ ok: false, kind: 'queued' });
    expect(state.log.some((l) => l.op === 'archive')).toBe(false);
  });

  it('deletes for good and hides the note even if a stale list still holds it', async () => {
    const { sync, state } = setup();
    const removed = await sync.remove(ID);
    expect(removed.ok).toBe(true);
    expect(state.stored).toBeNull();
    sync.ingest([note()]);
    expect(sync.view(ID)).toBeUndefined();
  });

  it('keeps the note when deleting fails', async () => {
    const { sync, state } = setup();
    state.failures.push(networkError());
    const removed = await sync.remove(ID);
    expect(removed).toMatchObject({ ok: false, kind: 'failed' });
    expect(sync.view(ID)).toBeDefined();
  });
});

describe('ingest', () => {
  it('does not overwrite a note that has changes of its own waiting', async () => {
    const { sync, state } = setup();
    state.failures.push(networkError());
    await sync.patchNote(ID, { title: 'Mine' });
    sync.ingest([note({ title: 'Older list answer' })]);
    expect(sync.view(ID)?.note.title).toBe('Mine');
  });

  it('takes a newer server version for a synced note and ignores an older one', () => {
    const { sync } = setup();
    sync.ingest([note({ title: 'Newer', updatedAt: '2026-12-01T12:00:00.000Z' })]);
    expect(sync.view(ID)?.note.title).toBe('Newer');
    sync.ingest([note({ title: 'Stale', updatedAt: '2026-12-01T09:00:00.000Z' })]);
    expect(sync.view(ID)?.note.title).toBe('Newer');
  });
});

describe('clear (sign-out, session lost, account switch)', () => {
  it('forgets notes and waiting writes and ignores answers still on their way', async () => {
    const { sync, state } = setup();
    state.failures.push(networkError());
    await sync.patchNote(ID, { pinned: true });
    expect(sync.waiting.value).toBe(1);

    sync.clear();
    expect(sync.view(ID)).toBeUndefined();
    expect(sync.waiting.value).toBe(0);
    expect(sync.queue.size).toBe(0);
    expect(sync.unconfirmed.value).toEqual([]);
    const before = state.log.length;
    await sync.retryAll();
    expect(state.log).toHaveLength(before);
  });

  it('discards the answer of a request that was in flight when the account changed', async () => {
    const { sync, state } = setup();
    let open: () => void = () => undefined;
    state.gate = new Promise<void>((resolve) => {
      open = resolve;
    });
    const pending = sync.patchNote(ID, { pinned: true });
    await Promise.resolve();
    await Promise.resolve();
    sync.clear();
    open();
    await pending;
    expect(sync.view(ID)).toBeUndefined();
  });
});

describe('field helpers', () => {
  it('newItem creates a UUIDv7 id', () => {
    expect(newItem('x').id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7/u);
  });
  it('NoteFields stay assignable from a stored note', () => {
    const fields: NoteFields = note();
    expect(fields.type).toBe('shopping');
  });
});
