import { computed, shallowRef } from 'vue';
import type { NotebookNote } from '@amigurumi/contracts';
import { isGone, isRetryableWrite } from '../../reader/lib/writeErrors.ts';
import {
  createWriteQueue,
  type WriteQueue,
  type WriteQueueOptions,
} from '../../reader/lib/writeQueue.ts';
import { uuidv7 } from '../../reader/lib/uuid.ts';
import { currentUpdatedAtOf, isRevisionConflict } from './conflict.ts';
import { fieldsOf, type NoteChanges, type NoteFields } from './model.ts';

/** `synced`: the server has it. `saving`: a request is in flight. `unsaved`: failed, will be retried. `conflict`: needs a choice. */
export type SyncStatus = 'synced' | 'saving' | 'unsaved' | 'conflict';

/** What the notebook sync needs from the outside. The pinia store wires these to the typed API client. */
export interface NotebookWriteApi {
  /** `createNotebookNote` with a client id: `201` for a new note and `200` for an idempotent replay both resolve. */
  create(input: NoteFields & { id: string }): Promise<NotebookNote>;
  /** `updateNotebookNote`: a partial change guarded by `expectedUpdatedAt`. */
  update(id: string, changes: NoteChanges, expectedUpdatedAt: string): Promise<NotebookNote>;
  get(id: string): Promise<NotebookNote>;
  archive(id: string): Promise<NotebookNote>;
  restore(id: string): Promise<NotebookNote>;
  remove(id: string): Promise<void>;
}

export interface NoteSyncDeps {
  api: () => NotebookWriteApi;
  now?: () => Date;
  queue?: WriteQueueOptions;
  /** Called after the server accepted a write (create, update, archive, restore, delete), e.g. to refresh lists. */
  onWritten?: () => void;
}

/**
 * How a write ended.
 * - `queued`: the network failed; the change is kept, shown as "not saved yet" and retried automatically.
 * - `conflict`: the server holds a newer version; the reader chooses (`resolveConflict`).
 * - `gone`: the note does not exist (any more) for this reader.
 * - `failed`: the server refused it (or an action that is not retried failed); a change that was applied on screen is rolled back.
 */
export type WriteResult =
  | { ok: true; note: NotebookNote }
  | { ok: false; kind: 'queued'; error: unknown }
  | { ok: false; kind: 'conflict'; currentUpdatedAt: string | null }
  | { ok: false; kind: 'gone'; error: unknown }
  | { ok: false; kind: 'failed'; error: unknown };

/** A note as the screens see it: the server version with the changes that are not confirmed yet applied. */
export interface NoteView {
  note: NotebookNote;
  status: SyncStatus;
  /** The server has not confirmed the creation yet. */
  isNew: boolean;
}

interface Entry {
  server: NotebookNote;
  /** Changes not sent yet. */
  pending: NoteChanges;
  /** Changes in the request that is in flight (still shown on screen). */
  sending: NoteChanges;
  status: SyncStatus;
  isNew: boolean;
  /** `updatedAt` reported by a `revision_conflict` answer. */
  conflictAt: string | null;
}

const hasKeys = (value: object): boolean => Object.keys(value).length > 0;
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
const noop = (): void => undefined;

function merged(entry: Entry): NotebookNote {
  return hasKeys(entry.pending) || hasKeys(entry.sending)
    ? { ...entry.server, ...entry.sending, ...entry.pending }
    : entry.server;
}

/** Drops changes that equal what the server already has (toggling back and forth sends nothing). */
function pruned(server: NotebookNote, changes: NoteChanges): NoteChanges {
  const next: NoteChanges = {};
  for (const key of Object.keys(changes) as (keyof NoteChanges)[]) {
    if (!same(changes[key], server[key])) Object.assign(next, { [key]: changes[key] });
  }
  return next;
}

/**
 * Optimistic, server-authoritative sync of notebook notes. In memory only: nothing is written to browser storage.
 *
 * - Edits (`patchNote`) show immediately and are sent as ONE partial PATCH per note at a time, guarded by the
 *   `updatedAt` the client holds. Edits made while a request is in flight go out in the next one.
 * - A network failure keeps the change on screen as "not saved yet", and the shared in-memory write queue retries it
 *   (timer, back online, app resumed, or by hand). A refusal (400, 404...) rolls the change back.
 * - `409 revision_conflict` stops the note and waits for `resolveConflict('mine' | 'theirs')`.
 * - `createNote` generates the UUIDv7 id on the client, so replays after a lost answer never duplicate the note.
 * - `clear()` forgets everything and discards answers still in flight (sign-out, session lost, another account).
 */
export function createNoteSync(deps: NoteSyncDeps) {
  const clock = deps.now ?? (() => new Date());
  const entries = shallowRef<ReadonlyMap<string, Entry>>(new Map());
  const deleted = shallowRef<ReadonlySet<string>>(new Set());
  const waiting = shallowRef(0);
  const chains = new Map<string, Promise<void>>();
  let epoch = 0;

  const queue: WriteQueue = createWriteQueue({
    ...deps.queue,
    onChange: (count) => {
      waiting.value = count;
      deps.queue?.onChange?.(count);
    },
  });

  function put(id: string, entry: Entry | null): void {
    const next = new Map(entries.value);
    if (entry) next.set(id, entry);
    else next.delete(id);
    entries.value = next;
  }
  function change(id: string, fn: (entry: Entry) => Entry): void {
    const current = entries.value.get(id);
    if (current) put(id, fn(current));
  }

  function view(id: string): NoteView | undefined {
    const entry = entries.value.get(id);
    return entry ? { note: merged(entry), status: entry.status, isNew: entry.isNew } : undefined;
  }

  /** Feeds notes read from the server. Never overwrites a note that has changes of its own waiting. */
  function ingest(notes: readonly NotebookNote[]): void {
    const next = new Map(entries.value);
    let touched = false;
    for (const note of notes) {
      if (deleted.value.has(note.id)) continue;
      const current = next.get(note.id);
      if (!current) {
        next.set(note.id, {
          server: note,
          pending: {},
          sending: {},
          status: 'synced',
          isNew: false,
          conflictAt: null,
        });
        touched = true;
      } else if (
        current.status === 'synced' &&
        !current.isNew &&
        !hasKeys(current.pending) &&
        !hasKeys(current.sending) &&
        note.updatedAt >= current.server.updatedAt
      ) {
        next.set(note.id, { ...current, server: note });
        touched = true;
      }
    }
    if (touched) entries.value = next;
  }

  /** Notes created here that the server has not confirmed yet, newest first. */
  const unconfirmed = computed<NoteView[]>(() =>
    [...entries.value.values()]
      .filter((entry) => entry.isNew)
      .map((entry) => ({ note: merged(entry), status: entry.status, isNew: true }))
      .sort((a, b) => b.note.createdAt.localeCompare(a.note.createdAt)),
  );
  /** Notes with changes the server has not accepted (failed or in conflict). */
  const unsavedCount = computed(
    () =>
      [...entries.value.values()].filter((e) => e.status === 'unsaved' || e.status === 'conflict')
        .length,
  );
  const isDeleted = (id: string): boolean => deleted.value.has(id);

  async function sendPending(id: string): Promise<WriteResult> {
    const entry = entries.value.get(id);
    if (!entry) return { ok: false, kind: 'gone', error: null };
    if (entry.status === 'conflict') {
      return { ok: false, kind: 'conflict', currentUpdatedAt: entry.conflictAt };
    }
    const sent = entry.pending;
    if (!entry.isNew && !hasKeys(sent)) {
      if (entry.status !== 'synced') change(id, (e) => ({ ...e, status: 'synced' }));
      return { ok: true, note: entry.server };
    }

    const myEpoch = epoch;
    change(id, (e) => ({ ...e, pending: {}, sending: sent, status: 'saving' }));
    try {
      const saved = entry.isNew
        ? await deps.api().create({ id, ...fieldsOf({ ...entry.server, ...sent }) })
        : await deps.api().update(id, sent, entry.server.updatedAt);
      if (myEpoch !== epoch) return { ok: true, note: saved };
      deps.onWritten?.();
      change(id, (e) => ({
        ...e,
        server: saved,
        sending: {},
        isNew: false,
        conflictAt: null,
        status: hasKeys(e.pending) ? 'saving' : 'synced',
      }));
      return { ok: true, note: saved };
    } catch (error) {
      if (myEpoch !== epoch) return { ok: false, kind: 'failed', error };
      const restoreSent = (e: Entry): Entry => ({
        ...e,
        sending: {},
        pending: { ...sent, ...e.pending },
      });
      if (isRetryableWrite(error)) {
        change(id, (e) => ({ ...restoreSent(e), status: 'unsaved' }));
        throw error;
      }
      if (isRevisionConflict(error)) {
        const currentUpdatedAt = currentUpdatedAtOf(error);
        change(id, (e) => ({
          ...restoreSent(e),
          status: 'conflict',
          conflictAt: currentUpdatedAt,
        }));
        return { ok: false, kind: 'conflict', currentUpdatedAt };
      }
      if (isGone(error)) {
        put(id, null);
        return { ok: false, kind: 'gone', error };
      }
      // Refused for good: roll the screen back to what the server has (a note that never existed disappears).
      if (entry.isNew) put(id, null);
      else change(id, (e) => ({ ...e, pending: {}, sending: {}, status: 'synced' }));
      return { ok: false, kind: 'failed', error };
    }
  }

  /** Runs `step` after every earlier write of this note finished, so one note never has two requests in flight. */
  function serial<T>(id: string, step: () => Promise<T>): Promise<T> {
    const run = (chains.get(id) ?? Promise.resolve()).then(step);
    chains.set(id, run.then(noop, noop));
    return run;
  }

  function retryLater(id: string): void {
    queue.enqueue(`note:${id}`, () => serial(id, () => sendPending(id)).then(noop));
  }

  function flush(id: string): Promise<WriteResult> {
    return serial(id, () => sendPending(id)).catch((error: unknown): WriteResult => {
      retryLater(id);
      return { ok: false, kind: 'queued', error };
    });
  }

  /** Creates a note. Its id is generated here (UUIDv7), so a retry or replay can never duplicate it. */
  function createNote(
    fields: NoteFields,
    id: string = uuidv7(),
  ): { id: string; result: Promise<WriteResult> } {
    const stamp = clock().toISOString();
    const note: NotebookNote = {
      id,
      ...fieldsOf(fields),
      completedAt: fields.completed ? stamp : null,
      archivedAt: null,
      createdAt: stamp,
      updatedAt: stamp,
    };
    put(id, {
      server: note,
      pending: {},
      sending: {},
      status: 'saving',
      isNew: true,
      conflictAt: null,
    });
    return { id, result: flush(id) };
  }

  /** Applies a change on screen at once and sends it. Resolves when the server answered (or the change was queued). */
  function patchNote(id: string, changes: NoteChanges): Promise<WriteResult> {
    const entry = entries.value.get(id);
    if (!entry) return Promise.resolve({ ok: false, kind: 'gone', error: null });
    const pending = entry.isNew
      ? { ...entry.pending, ...changes }
      : pruned({ ...entry.server, ...entry.sending }, { ...entry.pending, ...changes });
    const busy = hasKeys(pending) || hasKeys(entry.sending);
    const status: SyncStatus =
      entry.status === 'conflict' ? 'conflict' : busy ? 'saving' : 'synced';
    put(id, { ...entry, pending, status });
    return flush(id);
  }

  async function transition(id: string, action: 'archive' | 'restore'): Promise<WriteResult> {
    const before = await flush(id);
    if (!before.ok) return before;
    const myEpoch = epoch;
    try {
      const note = await deps.api()[action](id);
      if (myEpoch === epoch) {
        deps.onWritten?.();
        change(id, (e) => ({
          ...e,
          server: note,
          pending: {},
          sending: {},
          status: 'synced',
          isNew: false,
        }));
      }
      return { ok: true, note };
    } catch (error) {
      if (isGone(error)) {
        put(id, null);
        return { ok: false, kind: 'gone', error };
      }
      return { ok: false, kind: 'failed', error };
    }
  }

  const archive = (id: string): Promise<WriteResult> => transition(id, 'archive');
  const restore = (id: string): Promise<WriteResult> => transition(id, 'restore');

  /** Permanent delete. A note the server never saw answers 404, which counts as deleted. */
  async function remove(id: string): Promise<WriteResult> {
    const before = await flush(id);
    const entry = entries.value.get(id);
    // A note the server never confirmed may be dropped even while offline (a replayed create is harmless).
    const neverSent = entry?.isNew === true;
    const blocked =
      !before.ok && before.kind !== 'gone' && !(neverSent && before.kind === 'queued');
    if (blocked) return before;
    const myEpoch = epoch;
    try {
      await deps.api().remove(id);
    } catch (error) {
      const ignorable = isGone(error) || (neverSent && isRetryableWrite(error));
      if (!ignorable) return { ok: false, kind: 'failed', error };
    }
    if (myEpoch !== epoch) return { ok: false, kind: 'gone', error: null };
    deps.onWritten?.();
    const note = entry ? merged(entry) : null;
    put(id, null);
    deleted.value = new Set(deleted.value).add(id);
    return note ? { ok: true, note } : { ok: false, kind: 'gone', error: null };
  }

  /** The reader's choice after `409 revision_conflict`: keep their own changes, or take what is on the server. */
  async function resolveConflict(id: string, keep: 'mine' | 'theirs'): Promise<WriteResult> {
    const entry = entries.value.get(id);
    if (!entry) return { ok: false, kind: 'gone', error: null };
    try {
      if (keep === 'theirs') {
        const fresh = await deps.api().get(id);
        put(id, {
          server: fresh,
          pending: {},
          sending: {},
          status: 'synced',
          isNew: false,
          conflictAt: null,
        });
        return { ok: true, note: fresh };
      }
      const stamp = entry.conflictAt ?? (await deps.api().get(id)).updatedAt;
      change(id, (e) => ({
        ...e,
        server: { ...e.server, updatedAt: stamp },
        status: 'saving',
        conflictAt: null,
      }));
      return await flush(id);
    } catch (error) {
      if (isGone(error)) {
        put(id, null);
        return { ok: false, kind: 'gone', error };
      }
      return { ok: false, kind: 'failed', error };
    }
  }

  /** Forget everything (sign-out, session lost, another account) and ignore answers still on their way. */
  function clear(): void {
    epoch += 1;
    entries.value = new Map();
    deleted.value = new Set();
    chains.clear();
    queue.clear();
  }

  return {
    view,
    ingest,
    unconfirmed,
    unsavedCount,
    isDeleted,
    createNote,
    patchNote,
    archive,
    restore,
    remove,
    resolveConflict,
    retryAll: () => queue.flush(),
    clear,
    queue,
    /** Number of writes the queue is holding for a retry. */
    waiting: computed(() => waiting.value),
  };
}

export type NoteSync = ReturnType<typeof createNoteSync>;
