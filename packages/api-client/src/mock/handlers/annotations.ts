import { ok, type HandlerGroup } from '../types.ts';
import { notFound, withUser, withoutOwner } from './util.ts';
import { isPublished } from './views.ts';

export const annotationHandlers: HandlerGroup<
  | 'listHighlights'
  | 'putHighlight'
  | 'deleteHighlight'
  | 'listStickyNotes'
  | 'putStickyNote'
  | 'deleteStickyNote'
> = {
  listHighlights: withUser(({ db, input }, me) =>
    ok({
      items: db.highlights
        .filter(
          (h) =>
            h.userId === me.userId &&
            (!input.query.patternId || h.patternId === input.query.patternId),
        )
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
        .map(withoutOwner),
    }),
  ),

  putHighlight: withUser(({ db, input, now }, me) => {
    const id = input.params.id;
    const body = input.body;
    const pattern = db.patterns.get(body.patternId);
    if (!pattern || !isPublished(pattern)) return notFound('Pattern');
    const existing = db.highlights.find((h) => h.id === id);
    // An id that belongs to another reader looks like a missing resource.
    if (existing && existing.userId !== me.userId) return notFound('Highlight');
    const next = {
      id,
      userId: me.userId,
      patternId: body.patternId,
      anchor: body.anchor,
      color: body.color,
      createdAt: existing?.createdAt ?? now.toISOString(),
    };
    if (existing) Object.assign(existing, next);
    else db.highlights.push(next);
    return ok(withoutOwner(next));
  }),

  deleteHighlight: withUser(({ db, input }, me) => {
    const index = db.highlights.findIndex((h) => h.id === input.params.id);
    const row = db.highlights[index];
    if (!row || row.userId !== me.userId) return notFound('Highlight');
    db.highlights.splice(index, 1);
    return ok({ ok: true });
  }),

  listStickyNotes: withUser(({ db, input }, me) =>
    ok({
      items: db.notes
        .filter(
          (n) =>
            n.userId === me.userId &&
            (!input.query.patternId || n.patternId === input.query.patternId),
        )
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
        .map(withoutOwner),
    }),
  ),

  putStickyNote: withUser(({ db, input, now }, me) => {
    const id = input.params.id;
    const body = input.body;
    const pattern = db.patterns.get(body.patternId);
    if (!pattern || !isPublished(pattern)) return notFound('Pattern');
    const existing = db.notes.find((n) => n.id === id);
    if (existing && existing.userId !== me.userId) return notFound('Note');
    const stamp = now.toISOString();
    const next = {
      id,
      userId: me.userId,
      patternId: body.patternId,
      anchor: body.anchor,
      body: body.body,
      color: body.color,
      createdAt: existing?.createdAt ?? stamp,
      updatedAt: stamp,
    };
    if (existing) Object.assign(existing, next);
    else db.notes.push(next);
    return ok(withoutOwner(next));
  }),

  deleteStickyNote: withUser(({ db, input }, me) => {
    const index = db.notes.findIndex((n) => n.id === input.params.id);
    const row = db.notes[index];
    if (!row || row.userId !== me.userId) return notFound('Note');
    db.notes.splice(index, 1);
    return ok({ ok: true });
  }),
};
