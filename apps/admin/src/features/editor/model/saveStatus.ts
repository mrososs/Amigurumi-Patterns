import type { SaveState } from '../composables/usePatternDraft.ts';

export type SaveIndicator =
  'new' | 'unsaved' | 'saving' | 'saved' | 'error' | 'blocked' | 'conflict';

/** What the header's save indicator says. Conflicts and failures outrank everything; a clean state is "saved". */
export function saveIndicator(input: {
  saveState: SaveState;
  dirty: boolean;
  isNew: boolean;
}): SaveIndicator {
  const { saveState, dirty, isNew } = input;
  if (saveState === 'saving') return 'saving';
  if (saveState === 'conflict') return 'conflict';
  if (dirty) {
    if (saveState === 'error') return 'error';
    if (saveState === 'blocked') return 'blocked';
    return 'unsaved';
  }
  return isNew ? 'new' : 'saved';
}

export type AutosaveNote = 'on' | 'off-published' | 'off-new' | 'off';

/** Why autosave is (not) running, so the author is never left wondering whether a draft is safe. */
export function autosaveNote(input: {
  enabled: boolean;
  isNew: boolean;
  status: 'draft' | 'scheduled' | 'published' | 'archived';
  delayMs: number;
}): AutosaveNote {
  if (input.enabled) return 'on';
  if (input.delayMs <= 0) return 'off';
  if (input.isNew) return 'off-new';
  return input.status === 'draft' ? 'off' : 'off-published';
}
