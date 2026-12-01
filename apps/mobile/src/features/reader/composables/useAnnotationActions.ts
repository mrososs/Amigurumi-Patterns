import { computed, reactive, ref, shallowRef, type Ref } from 'vue';
import type { Anchor } from '@amigurumi/article-schema';
import type { HighlightColor } from '@amigurumi/contracts';
import type { ActionResult, useAnnotations } from './useAnnotations.ts';
import type { ActiveSelection, ToolbarRect } from './useSelectionToolbar.ts';

type Annotations = ReturnType<typeof useAnnotations>;
type Failure = Extract<ActionResult, { ok: false }>;

export interface NoteSheetState {
  open: boolean;
  mode: 'add' | 'edit';
  id: string | null;
  anchor: Anchor | null;
  body: string;
  color: HighlightColor;
  saving: boolean;
}

export type ToolbarMode = 'new' | 'existing' | 'reattach';

export interface AnnotationActionDeps {
  annotations: Annotations;
  selection: Ref<ActiveSelection | null>;
  clearSelection: () => void;
  signedIn: Ref<boolean>;
  protectedPattern: Ref<boolean>;
  /** The element that contains the rendered article (to locate a tapped highlight). */
  root: Ref<HTMLElement | null>;
  /** Id of the orphaned note or highlight the reader is re-attaching, when the reader was opened for that. */
  reattachId: Ref<string | null>;
  notify: (
    key:
      'highlightSaved' | 'highlightRemoved' | 'noteSaved' | 'noteDeleted' | 'copied' | 'reattached',
  ) => void;
  /** A write failed: `queued` means it is kept and retried, otherwise the server refused it and it was rolled back. */
  notifyFailure: (failure: Failure) => void;
  copyText: (text: string) => Promise<boolean>;
}

/**
 * Glue between the selection toolbar, the saved annotations and the note editor sheet:
 * a new selection → toolbar (`new`); a tapped highlight → toolbar (`existing`); a tapped note → editor (`edit`);
 * a selection while re-attaching an orphaned note → toolbar (`reattach`).
 */
export function useAnnotationActions(deps: AnnotationActionDeps) {
  const color = ref<HighlightColor>('yellow');
  const tapped = shallowRef<{ id: string; rect: ToolbarRect } | null>(null);
  const noteSheet = reactive<NoteSheetState>({
    open: false,
    mode: 'add',
    id: null,
    anchor: null,
    body: '',
    color: 'yellow',
    saving: false,
  });

  const toolbar = computed<{ mode: ToolbarMode; rect: ToolbarRect } | null>(() => {
    if (noteSheet.open) return null;
    if (deps.selection.value) {
      return {
        mode: deps.reattachId.value ? 'reattach' : 'new',
        rect: deps.selection.value.rect,
      };
    }
    if (tapped.value && !deps.reattachId.value)
      return { mode: 'existing', rect: tapped.value.rect };
    return null;
  });

  function rectOf(id: string): ToolbarRect | null {
    const el = deps.root.value?.querySelector(`mark[data-annotation-id="${id}"]`);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, left: r.left, right: r.right };
  }

  /** Re-measure a tapped highlight after scrolling so the toolbar follows it. */
  function refreshTapped(): void {
    if (!tapped.value) return;
    const rect = rectOf(tapped.value.id);
    tapped.value = rect ? { id: tapped.value.id, rect } : null;
  }

  function dismiss(): void {
    tapped.value = null;
    deps.clearSelection();
  }

  function openNote(sheet: Partial<NoteSheetState> & { anchor: Anchor }): void {
    Object.assign(noteSheet, {
      open: true,
      mode: 'add',
      id: null,
      body: '',
      color: color.value,
      saving: false,
      ...sheet,
    });
    tapped.value = null;
  }

  /** Report a result: success key, or the failure (kept for retry, or refused). */
  function report(
    result: ActionResult,
    okKey: Parameters<AnnotationActionDeps['notify']>[0],
  ): void {
    if (result.ok) deps.notify(okKey);
    else deps.notifyFailure(result);
  }

  async function highlight(): Promise<void> {
    const sel = deps.selection.value;
    if (!sel || !deps.signedIn.value) return;
    const result = await deps.annotations.saveHighlight(sel.anchor, color.value);
    deps.clearSelection();
    report(result, 'highlightSaved');
  }

  function addNote(): void {
    if (!deps.signedIn.value) return;
    const sel = deps.selection.value;
    if (sel) {
      openNote({ anchor: sel.anchor, color: color.value });
      deps.clearSelection();
      return;
    }
    const id = tapped.value?.id;
    const entry = id ? deps.annotations.find(id) : undefined;
    if (entry) openNote({ anchor: entry.anchor, color: entry.color });
  }

  async function copy(): Promise<void> {
    const sel = deps.selection.value;
    if (!sel || deps.protectedPattern.value) return;
    const ok = await deps.copyText(sel.text);
    if (ok) deps.notify('copied');
    deps.clearSelection();
  }

  /** Attach the orphaned note or highlight to the text that is selected now (same id, new anchor). */
  async function attachHere(): Promise<boolean> {
    const sel = deps.selection.value;
    const id = deps.reattachId.value;
    if (!sel || !id || !deps.signedIn.value) return false;
    const result = await deps.annotations.reattach(id, sel.anchor);
    deps.clearSelection();
    report(result, 'reattached');
    return result.ok || result.queued;
  }

  /** Recolour the tapped highlight, or just change the colour for the selection that is about to be saved. */
  async function changeColor(next: HighlightColor): Promise<void> {
    color.value = next;
    const id = tapped.value?.id;
    const entry = id ? deps.annotations.find(id) : undefined;
    if (entry?.kind === 'highlight') {
      const result = await deps.annotations.saveHighlight(entry.anchor, next, entry.id);
      if (!result.ok) deps.notifyFailure(result);
    }
  }

  async function removeTapped(): Promise<void> {
    const id = tapped.value?.id;
    if (!id) return;
    tapped.value = null;
    report(await deps.annotations.removeHighlight(id), 'highlightRemoved');
  }

  /** A highlight or note drawn in the article was tapped. */
  function onAnnotationClick(id: string): void {
    const entry = deps.annotations.find(id);
    if (!entry) return;
    // A tap that ends a text selection must not also open the annotation.
    if (deps.selection.value) return;
    if (entry.kind === 'note') {
      if (!deps.signedIn.value) return;
      openNote({
        mode: 'edit',
        id: entry.id,
        anchor: entry.anchor,
        body: entry.body ?? '',
        color: entry.color,
      });
      return;
    }
    const rect = rectOf(id);
    if (rect) {
      color.value = entry.color;
      tapped.value = { id, rect };
    }
  }

  async function saveNote(value: { body: string; color: HighlightColor }): Promise<void> {
    if (!noteSheet.anchor) return;
    noteSheet.saving = true;
    const result = await deps.annotations.saveNote({
      ...(noteSheet.id ? { id: noteSheet.id } : {}),
      anchor: noteSheet.anchor,
      body: value.body,
      color: value.color,
    });
    noteSheet.saving = false;
    // A queued write is kept and retried: the editor can close. A refused one keeps the editor open.
    if (result.ok || result.queued) noteSheet.open = false;
    report(result, 'noteSaved');
  }

  async function deleteNote(): Promise<void> {
    if (!noteSheet.id) return;
    const result = await deps.annotations.removeNote(noteSheet.id);
    if (result.ok || result.queued) noteSheet.open = false;
    report(result, 'noteDeleted');
  }

  return {
    color,
    toolbar,
    noteSheet,
    dismiss,
    highlight,
    addNote,
    copy,
    attachHere,
    changeColor,
    removeTapped,
    onAnnotationClick,
    saveNote,
    deleteNote,
    refreshTapped,
    /** Hide the toolbar of a tapped highlight (a tap elsewhere in the article). */
    closeTapped: () => {
      tapped.value = null;
    },
    openNote,
    closeNote: () => {
      noteSheet.open = false;
    },
  };
}
