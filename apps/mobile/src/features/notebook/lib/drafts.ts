import type { NoteFields } from './model.ts';
import { fieldsOf } from './model.ts';

export interface Draft {
  fields: NoteFields;
  /** Epoch ms of the last change. */
  savedAt: number;
}

/**
 * Unsaved editor content, kept per signed-in reader so a note is not lost when the editor is left by accident.
 *
 * MEMORY ONLY: note text is private and the app never writes it to browser storage (see `native/storage.ts`), so a draft
 * survives closing the editor and moving around the app, not a restart. The key always includes the reader id, so a
 * draft of one account can never be read under another; `clear()` forgets every draft (sign-out, session lost, switch).
 *
 * Scopes: `new:<type>` for a note being written, `edit:<noteId>` for an existing note.
 */
export function createDraftStore(userId: () => string | null, now: () => number = Date.now) {
  const drafts = new Map<string, Draft>();
  const keyOf = (user: string, scope: string): string => `${user}:${scope}`;

  return {
    save(scope: string, fields: NoteFields): void {
      const user = userId();
      if (user === null) return;
      drafts.set(keyOf(user, scope), { fields: fieldsOf(fields), savedAt: now() });
    },
    load(scope: string): Draft | null {
      const user = userId();
      if (user === null) return null;
      const draft = drafts.get(keyOf(user, scope));
      return draft ? { fields: fieldsOf(draft.fields), savedAt: draft.savedAt } : null;
    },
    discard(scope: string): void {
      const user = userId();
      if (user !== null) drafts.delete(keyOf(user, scope));
    },
    /** Forget every draft of every account. */
    clear(): void {
      drafts.clear();
    },
    get size(): number {
      return drafts.size;
    },
  };
}

export type DraftStore = ReturnType<typeof createDraftStore>;
