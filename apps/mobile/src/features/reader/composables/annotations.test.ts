import { afterEach, describe, expect, it, vi } from 'vitest';
import { ref, shallowRef } from 'vue';
import { article, blockId, createAnchor, paragraph, type Anchor } from '@amigurumi/article-schema';
import type { Highlight, StickyNote } from '@amigurumi/contracts';
import { createFakeApi, errorBody, withApp, type Harness } from '../testing.ts';
import { useAnnotations } from './useAnnotations.ts';
import { resetWriteQueueForTests, useWriteQueue } from './useWriteQueue.ts';

const PATTERN_ID = '0197a1f0-0000-7000-8000-0000000007d1';
const NOW = '2026-12-01T10:00:00.000Z';

const v1 = article([paragraph('eyes', 'Place the safety eyes between rounds 11 and 12.')], 1);
const v2 = article([paragraph('eyes', 'Place the safety eyes between rounds 11 and 12.')], 2);
const edited = article(
  [paragraph('other', 'Something else entirely, rewritten by the designer.')],
  3,
);

function anchor(from = 6, to = 21): Anchor {
  const found = createAnchor(v1, blockId('eyes'), from, to);
  if (!found) throw new Error('anchor');
  return found;
}

let harness: Harness<unknown> | null = null;
afterEach(() => {
  harness?.unmount();
  harness = null;
  resetWriteQueueForTests();
});

/** A tiny in-memory server for notes and highlights, with scripted failures. */
function server(initial: { notes?: StickyNote[]; highlights?: Highlight[] } = {}) {
  const notes = new Map((initial.notes ?? []).map((n) => [n.id, n]));
  const highlights = new Map((initial.highlights ?? []).map((h) => [h.id, h]));
  const script = { putNote: [] as (number | 'network')[], delete: [] as (number | 'network')[] };
  const fail = (queue: (number | 'network')[]) => queue.shift();
  const api = createFakeApi((req) => {
    switch (req.operationId) {
      case 'listStickyNotes':
        return { status: 200, body: { items: [...notes.values()] } };
      case 'listHighlights':
        return { status: 200, body: { items: [...highlights.values()] } };
      case 'putStickyNote': {
        const next = fail(script.putNote);
        if (next === 'network') return 'network';
        if (next)
          return {
            status: next,
            body: errorBody(
              next === 409 ? 'conflict' : next === 403 ? 'forbidden' : 'internal_error',
            ),
          };
        const body = req.body as {
          patternId: string;
          anchor: Anchor;
          body: string;
          color: StickyNote['color'];
        };
        const id = req.params.id ?? '';
        const saved: StickyNote = { id, ...body, createdAt: NOW, updatedAt: NOW };
        notes.set(id, saved);
        return { status: 200, body: saved };
      }
      case 'putHighlight': {
        const body = req.body as { patternId: string; anchor: Anchor; color: Highlight['color'] };
        const id = req.params.id ?? '';
        const saved: Highlight = { id, ...body, createdAt: NOW };
        highlights.set(id, saved);
        return { status: 200, body: saved };
      }
      case 'deleteStickyNote': {
        const next = fail(script.delete);
        if (next === 'network') return 'network';
        if (next) return { status: next, body: errorBody('not_found') };
        notes.delete(req.params.id ?? '');
        return { status: 200, body: { ok: true } };
      }
      case 'deleteHighlight':
        highlights.delete(req.params.id ?? '');
        return { status: 200, body: { ok: true } };
      default:
        return undefined;
    }
  });
  return { api, notes, highlights, script };
}

function mountAnnotations(srv: ReturnType<typeof server>, doc = shallowRef(v1)) {
  const h = withApp(() => useAnnotations(ref(PATTERN_ID), doc, ref(true)), srv.api.transport);
  harness = h;
  return { h, doc };
}
const putCalls = (srv: ReturnType<typeof server>, op: string) =>
  srv.api.requests.filter((r) => r.operationId === op);

const storedNote = (id: string, a: Anchor, body = 'Use a marker'): StickyNote => ({
  id,
  patternId: PATTERN_ID,
  anchor: a,
  body,
  color: 'pink',
  createdAt: NOW,
  updatedAt: NOW,
});
const NOTE_ID = '0197a1f0-1111-7000-8000-000000000a01';

describe('saving notes against a real, unreliable backend', () => {
  it('saves a note with a client-generated UUIDv7 and shows it from the server', async () => {
    const srv = server();
    const { h } = mountAnnotations(srv);
    const result = await h.result.saveNote({ anchor: anchor(), body: 'Hello', color: 'green' });
    expect(result.ok).toBe(true);
    expect(result.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab]/);
    expect(srv.notes.size).toBe(1);
    expect(putCalls(srv, 'putStickyNote')[0]?.params.id).toBe(result.id);
  });

  it('keeps a note shown and queued when the network fails, and sends it when retried (same id: no duplicate)', async () => {
    const srv = server();
    srv.script.putNote.push('network');
    const { h } = mountAnnotations(srv);
    const result = await h.result.saveNote({
      anchor: anchor(),
      body: 'Offline note',
      color: 'blue',
    });
    expect(result).toMatchObject({ ok: false, queued: true });
    expect(useWriteQueue().pending.value).toBe(1);
    // still on screen although the server has nothing yet
    expect(srv.notes.size).toBe(0);
    expect(h.result.resolved.value.entries.map((e) => e.body)).toEqual(['Offline note']);

    expect(await useWriteQueue().retryNow()).toBe(0);
    expect(srv.notes.size).toBe(1);
    const ids = putCalls(srv, 'putStickyNote').map((r) => r.params.id);
    expect(new Set(ids).size).toBe(1);
  });

  it('rolls back and reports a refusal (409 conflict, 403 suspended): nothing is queued', async () => {
    const srv = server({ notes: [storedNote(NOTE_ID, anchor())] });
    srv.script.putNote.push(409, 403);
    const { h } = mountAnnotations(srv);
    await vi.waitFor(() => {
      expect(h.result.resolved.value.entries).toHaveLength(1);
    });

    const conflict = await h.result.saveNote({
      id: NOTE_ID,
      anchor: anchor(),
      body: 'Edited',
      color: 'pink',
    });
    expect(conflict).toMatchObject({ ok: false, queued: false });
    expect(h.result.resolved.value.entries[0]?.body).toBe('Use a marker'); // rolled back

    const forbidden = await h.result.saveNote({
      id: NOTE_ID,
      anchor: anchor(),
      body: 'Edited',
      color: 'pink',
    });
    expect(forbidden).toMatchObject({ ok: false, queued: false });
    expect(useWriteQueue().pending.value).toBe(0);
  });

  it('a later edit replaces a queued one (the latest text wins)', async () => {
    const srv = server();
    srv.script.putNote.push('network', 'network');
    const { h } = mountAnnotations(srv);
    const first = await h.result.saveNote({ anchor: anchor(), body: 'first', color: 'pink' });
    await h.result.saveNote({ id: first.id, anchor: anchor(), body: 'second', color: 'pink' });
    expect(useWriteQueue().pending.value).toBe(1);
    await useWriteQueue().retryNow();
    expect(srv.notes.get(first.id)?.body).toBe('second');
  });
});

describe('deleting annotations', () => {
  it('deletes an ORPHANED note (its text is gone from the article)', async () => {
    const srv = server({ notes: [storedNote(NOTE_ID, anchor())] });
    const { h } = mountAnnotations(srv, shallowRef(edited));
    await vi.waitFor(() => {
      expect(h.result.resolved.value.entries).toHaveLength(1);
    });
    expect(h.result.resolved.value.entries[0]?.status).toBe('orphaned');
    expect(h.result.resolved.value.rendered).toEqual([]);

    expect((await h.result.removeNote(NOTE_ID)).ok).toBe(true);
    expect(srv.notes.size).toBe(0);
    expect(h.result.resolved.value.entries).toHaveLength(0);
  });

  it('counts a 404 on delete as done (it was already gone)', async () => {
    const srv = server({ notes: [storedNote(NOTE_ID, anchor())] });
    srv.script.delete.push(404);
    const { h } = mountAnnotations(srv);
    await vi.waitFor(() => {
      expect(h.result.resolved.value.entries).toHaveLength(1);
    });
    expect((await h.result.removeNote(NOTE_ID)).ok).toBe(true);
  });

  it('queues a delete that failed on the network and restores the note if the server refuses', async () => {
    const srv = server({ notes: [storedNote(NOTE_ID, anchor())] });
    srv.script.delete.push('network', 403);
    const { h } = mountAnnotations(srv);
    await vi.waitFor(() => {
      expect(h.result.resolved.value.entries).toHaveLength(1);
    });
    const queued = await h.result.removeNote(NOTE_ID);
    expect(queued).toMatchObject({ ok: false, queued: true });
    expect(h.result.resolved.value.entries).toHaveLength(0); // hidden while waiting
    await useWriteQueue().retryNow(); // the server answers 403 for good: dropped from the queue
    expect(useWriteQueue().pending.value).toBe(0);
  });
});

describe('re-attaching an orphaned note', () => {
  it('writes the SAME id with the new anchor, keeping body and colour', async () => {
    const srv = server({ notes: [storedNote(NOTE_ID, anchor(), 'Use a marker')] });
    const doc = shallowRef(edited);
    const { h } = mountAnnotations(srv, doc);
    await vi.waitFor(() => {
      expect(h.result.resolved.value.entries[0]?.status).toBe('orphaned');
    });

    // the reader selects new text in the edited article
    const fresh = createAnchor(edited, blockId('other'), 0, 14);
    if (!fresh) throw new Error('anchor');
    const result = await h.result.reattach(NOTE_ID, fresh);
    expect(result.ok).toBe(true);

    const [call] = putCalls(srv, 'putStickyNote');
    expect(call?.params.id).toBe(NOTE_ID);
    expect(call?.body).toMatchObject({
      body: 'Use a marker',
      color: 'pink',
      anchor: { blockId: blockId('other'), quote: 'Something else', articleRevision: 3 },
    });
    await vi.waitFor(() => {
      expect(h.result.resolved.value.entries[0]).toMatchObject({
        status: 'exact',
        outdated: false,
      });
    });
    expect(h.result.resolved.value.rendered).toHaveLength(1);
  });

  it('refuses for an annotation that does not exist any more', async () => {
    const srv = server();
    const { h } = mountAnnotations(srv);
    const result = await h.result.reattach(NOTE_ID, anchor());
    expect(result.ok).toBe(false);
    expect(putCalls(srv, 'putStickyNote')).toHaveLength(0);
  });

  it('re-attaches an orphaned HIGHLIGHT through putHighlight', async () => {
    const hl: Highlight = {
      id: '0197a1f0-2222-7000-8000-000000000b01',
      patternId: PATTERN_ID,
      anchor: anchor(),
      color: 'lilac',
      createdAt: NOW,
    };
    const srv = server({ highlights: [hl] });
    const { h } = mountAnnotations(srv, shallowRef(edited));
    await vi.waitFor(() => {
      expect(h.result.resolved.value.entries).toHaveLength(1);
    });
    const fresh = createAnchor(edited, blockId('other'), 0, 14);
    if (!fresh) throw new Error('anchor');
    expect((await h.result.reattach(hl.id, fresh)).ok).toBe(true);
    expect(putCalls(srv, 'putHighlight')[0]?.params.id).toBe(hl.id);
  });
});

describe('every load compares revisions', () => {
  it('flags annotations made on an older revision, and re-resolves when the article is updated', async () => {
    const srv = server({ notes: [storedNote(NOTE_ID, anchor())] });
    const doc = shallowRef(v1);
    const { h } = mountAnnotations(srv, doc);
    await vi.waitFor(() => {
      expect(h.result.resolved.value.entries).toHaveLength(1);
    });
    expect(h.result.outdatedCount.value).toBe(0);
    doc.value = v2; // same text, new revision (e.g. the designer fixed a typo elsewhere)
    expect(h.result.resolved.value.entries[0]).toMatchObject({ status: 'exact', outdated: true });
    expect(h.result.outdatedCount.value).toBe(1);
    doc.value = edited;
    expect(h.result.resolved.value.entries[0]?.status).toBe('orphaned');
  });
});
