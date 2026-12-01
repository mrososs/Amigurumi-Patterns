import { computed, ref, watch } from 'vue';
import type { Draft } from '../lib/drafts.ts';
import { cleanFields } from '../lib/validation.ts';
import { emptyFields, fieldsOf, type NoteChanges, type NoteFields } from '../lib/model.ts';
import type { Notebook } from './useNotebook.ts';

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** The fields of `next` that differ from `base` (what a PATCH needs to carry). */
export function diffFields(base: NoteFields, next: NoteFields): NoteChanges {
  const changes: NoteChanges = {};
  for (const key of Object.keys(next) as (keyof NoteFields)[]) {
    if (!same(base[key], next[key])) Object.assign(changes, { [key]: next[key] });
  }
  return changes;
}

/**
 * Form state of the note editor: the working copy, the version it started from, whether anything changed, and the
 * per-reader draft. Every change is written to the draft (memory, user-scoped); an unsaved draft found when the editor
 * opens is OFFERED, never applied silently. `markSaved()` clears the draft and switches the leave guard off.
 *
 * `source` is where the note starts: a blank note for "new", the loaded note for "edit" (it may arrive later).
 */
export function useNoteEditor(
  scope: () => string,
  source: () => NoteFields | null,
  notebook: Notebook,
) {
  const baseline = ref<NoteFields | null>(null);
  const fields = ref<NoteFields>(emptyFields('note'));
  const draftOffer = ref<Draft | null>(null);
  const saved = ref(false);

  const ready = computed(() => baseline.value !== null);
  /** What would be sent: the form with blank rows and spaces removed. */
  const cleaned = computed(() => cleanFields(fields.value));
  const dirty = computed(
    () =>
      !saved.value && baseline.value !== null && !same(cleaned.value, cleanFields(baseline.value)),
  );

  function start(initial: NoteFields): void {
    baseline.value = fieldsOf(initial);
    fields.value = fieldsOf(initial);
    saved.value = false;
    const draft = notebook.loadDraft(scope());
    draftOffer.value =
      draft && !same(cleanFields(draft.fields), cleanFields(initial)) ? draft : null;
  }

  watch(
    source,
    (initial) => {
      if (initial && baseline.value === null) start(initial);
    },
    { immediate: true },
  );

  // Keep the draft current. While an old draft is waiting for the reader's answer it must not be overwritten.
  watch(
    fields,
    () => {
      if (!baseline.value || saved.value || draftOffer.value) return;
      if (dirty.value) notebook.saveDraft(scope(), fields.value);
      else notebook.discardDraft(scope());
    },
    { deep: true },
  );

  function restoreDraft(): void {
    if (draftOffer.value) fields.value = fieldsOf(draftOffer.value.fields);
    draftOffer.value = null;
  }
  function discardOfferedDraft(): void {
    notebook.discardDraft(scope());
    draftOffer.value = null;
  }
  /** The note reached the server (or the retry queue): the draft is no longer needed and leaving is fine. */
  function markSaved(): void {
    saved.value = true;
    notebook.discardDraft(scope());
  }
  /** Start again from a new base (after "load the latest" in a conflict). */
  function rebase(next: NoteFields): void {
    notebook.discardDraft(scope());
    draftOffer.value = null;
    baseline.value = fieldsOf(next);
    fields.value = fieldsOf(next);
    saved.value = false;
  }

  return {
    fields,
    baseline,
    ready,
    cleaned,
    dirty,
    draftOffer,
    restoreDraft,
    discardOfferedDraft,
    markSaved,
    rebase,
  };
}
