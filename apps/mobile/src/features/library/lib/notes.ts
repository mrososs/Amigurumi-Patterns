import type { StickyNote } from '@amigurumi/contracts';
import type { PatternBrief } from './patternLookup.ts';

export interface NoteGroup {
  patternId: string;
  /** `undefined` when the pattern is not among the reader's saved, in-progress or completed patterns. */
  pattern: PatternBrief | undefined;
  notes: StickyNote[];
}

/**
 * Groups notes by pattern for "My notes", newest activity first, and filters by a search text over the quote, the note
 * and the pattern title. Notes inside a group are in the order they were last edited, newest first.
 */
export function groupNotesByPattern(
  notes: readonly StickyNote[],
  query: string,
  patterns: ReadonlyMap<string, PatternBrief>,
): NoteGroup[] {
  const needle = query.trim().toLocaleLowerCase();
  const groups = new Map<string, NoteGroup>();

  for (const note of notes) {
    const pattern = patterns.get(note.patternId);
    const haystack = [note.anchor.quote, note.body, pattern?.title ?? '']
      .join('\n')
      .toLocaleLowerCase();
    if (needle && !haystack.includes(needle)) continue;
    const group = groups.get(note.patternId) ?? { patternId: note.patternId, pattern, notes: [] };
    group.notes.push(note);
    groups.set(note.patternId, group);
  }

  for (const group of groups.values()) {
    group.notes.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }
  return [...groups.values()].sort((a, b) =>
    (b.notes[0]?.updatedAt ?? '').localeCompare(a.notes[0]?.updatedAt ?? ''),
  );
}
