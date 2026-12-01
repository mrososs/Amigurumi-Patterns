import { computed, reactive, ref, shallowRef, watch } from 'vue';
import { isApiClientError, type ApiClient, type FieldIssue } from '@amigurumi/api-client';
import type { AdminPattern, MediaRef } from '@amigurumi/contracts';
import { debounce } from './debounce.ts';
import {
  EMPTY_META,
  emptyForm,
  formFromPattern,
  formToFields,
  metaFromPattern,
  validateForm,
  type PatternForm,
  type PatternMeta,
} from '../model/form.ts';
import { issuesFromServer, type ArticleCheck, type ArticleIssue } from '../model/issues.ts';
import { buildSaveRequest, type SavedSnapshot } from '../model/saveRequest.ts';
import { slugify } from '../model/slug.ts';

export type SaveState = 'idle' | 'saving' | 'saved' | 'error' | 'blocked' | 'conflict';
export type SaveOutcome = 'saved' | 'none' | 'blocked' | 'conflict' | 'error';
export type SaveReason = 'manual' | 'auto' | 'publish';

export interface DraftOptions {
  client: Pick<ApiClient, 'call'>;
  /** The stored pattern being edited, or `null` for a new one. */
  pattern: AdminPattern | null;
  defaults?: Partial<PatternForm>;
  /** Milliseconds after the last change before a draft is saved. `0` disables autosave. */
  autosaveDelay?: number;
  now?: () => number;
  /** Media delivered with every stored pattern the API returns (keyed by media id): the host keeps its registry current. */
  onStoredMedia?: (media: Record<string, MediaRef>) => void;
  /** Runs the editor's pending (debounced) validation so a save never works from a stale result. */
  flushValidation?: () => void;
  /** "Reload theirs": the host replaces the editor content with the stored article. */
  applyRemoteContent: (pattern: AdminPattern) => void;
}

export interface ConflictState {
  /** The stored version that won, once fetched. */
  theirs: AdminPattern | null;
  loading: boolean;
  failed: boolean;
  /** The stored revision as reported by the 409 itself (`details[0].message`), when it was readable. */
  currentRevision: number | null;
}

/**
 * The real API answers `409 revision_conflict` with the stored revision in `details[0].message`
 * (`[{ path: 'revision', message: '2' }]`). Anything that is not a positive integer is ignored.
 */
export function conflictRevision(error: unknown): number | null {
  if (!isApiClientError(error)) return null;
  const value = Number(error.details[0]?.message);
  return Number.isInteger(value) && value >= 1 ? value : null;
}

/**
 * The edit session of one pattern: metadata form, article state, saving, autosave and revision conflicts.
 * Framework-light on purpose (refs only, an injected client) so every save path is unit-testable.
 */
export function usePatternDraft(options: DraftOptions) {
  const { client } = options;
  const now = options.now ?? Date.now;
  const loaded = options.pattern;

  const form = reactive<PatternForm>(
    loaded ? formFromPattern(loaded) : emptyForm(options.defaults),
  );
  const patternId = ref<string | null>(loaded?.id ?? null);
  const revision = ref(loaded?.article.revision ?? 0);
  const meta = ref<PatternMeta>(loaded ? metaFromPattern(loaded) : EMPTY_META);

  const articleSig = ref<string | null>(null);
  const articleCheck = shallowRef<ArticleCheck | null>(null);
  const snapshot = shallowRef<SavedSnapshot>({ fields: formToFields(form), contentSig: '' });
  let snapshotPending = true;

  const saveState = ref<SaveState>('idle');
  const saveError = ref<string | null>(null);
  /** Server-side details of the last failed save (the UI translates the code), and those that point into the article. */
  const saveDetails = ref<readonly FieldIssue[]>([]);
  const serverIssues = shallowRef<readonly ArticleIssue[]>([]);
  const lastSavedAt = ref<number | null>(loaded ? Date.parse(loaded.updatedAt) : null);
  const showFormErrors = ref(false);
  const conflict = ref<ConflictState | null>(null);
  const conflictOpen = ref(false);
  let inflight: Promise<SaveOutcome> | null = null;
  let queued: Promise<SaveOutcome> | null = null;
  let queuedReason: SaveReason = 'auto';
  let queuedForce = false;

  // ── derived state ────────────────────────────────────────────────────
  const fieldsSig = computed(() => JSON.stringify(formToFields(form)));
  const dirty = computed(
    () =>
      fieldsSig.value !== JSON.stringify(snapshot.value.fields) ||
      (articleSig.value !== null && articleSig.value !== snapshot.value.contentSig),
  );
  const formIssues = computed(() => validateForm(form));
  const isNew = computed(() => patternId.value === null);
  /** An archived pattern is read-only until it is restored to a draft. */
  const readOnly = computed(() => meta.value.status === 'archived');
  const autosaveEnabled = computed(
    () =>
      (options.autosaveDelay ?? 2500) > 0 &&
      patternId.value !== null &&
      meta.value.status === 'draft',
  );

  // ── slug follows the title until the author edits it ──────────────────
  watch(
    () => form.title,
    (title) => {
      if (!form.slugTouched) form.slug = slugify(title);
    },
    { flush: 'sync' },
  );

  // ── article ───────────────────────────────────────────────────────────
  /** Called by the editor on every change with the content signature (drives the unsaved indicator). */
  function setSignature(sig: string) {
    if (sig !== articleSig.value) serverIssues.value = [];
    articleSig.value = sig;
    if (snapshotPending) {
      // The first state after load (or after "reload theirs") is the stored content by definition.
      snapshot.value = { ...snapshot.value, contentSig: sig };
      snapshotPending = false;
    }
  }

  /** Called by the editor when (debounced) validation of the article has finished. */
  function setCheck(check: ArticleCheck) {
    articleCheck.value = check;
  }

  function mergeMedia(pattern: AdminPattern) {
    options.onStoredMedia?.(pattern.media);
  }

  // ── saving ────────────────────────────────────────────────────────────
  async function runSave(reason: SaveReason, force: boolean): Promise<SaveOutcome> {
    if (reason !== 'auto') showFormErrors.value = true;
    options.flushValidation?.();
    const check = articleCheck.value;
    if (formIssues.value.length > 0 || !check || !check.valid || articleSig.value === null) {
      saveState.value = 'blocked';
      return 'blocked';
    }

    const request = buildSaveRequest({
      patternId: patternId.value,
      form,
      article: check.article,
      expectedRevision: revision.value,
      saved: snapshot.value,
      force,
    });
    if (request.kind === 'none') {
      saveState.value = 'saved';
      return 'none';
    }

    const sent: SavedSnapshot = { fields: formToFields(form), contentSig: articleSig.value };
    saveState.value = 'saving';
    saveError.value = null;
    saveDetails.value = [];
    try {
      const saved =
        request.kind === 'create'
          ? await client.call('adminCreatePattern', { body: request.body })
          : await client.call('adminUpdatePattern', {
              params: { id: patternId.value ?? '' },
              body: request.body,
            });
      patternId.value = saved.id;
      revision.value = saved.article.revision;
      meta.value = metaFromPattern(saved);
      mergeMedia(saved);
      snapshot.value = sent;
      lastSavedAt.value = now();
      conflict.value = null;
      conflictOpen.value = false;
      serverIssues.value = [];
      saveState.value = 'saved';
      return 'saved';
    } catch (error) {
      if (isApiClientError(error) && error.code === 'revision_conflict') {
        saveState.value = 'conflict';
        void openConflict(conflictRevision(error));
        return 'conflict';
      }
      // Anything else (network, 5xx, validation): nothing was saved, the edit stays dirty and the guard stays armed.
      saveState.value = 'error';
      saveError.value = isApiClientError(error) ? error.code : 'unknown';
      if (isApiClientError(error)) {
        saveDetails.value = error.details;
        if (error.code === 'validation_failed' || error.code === 'content_unsafe') {
          serverIssues.value = issuesFromServer(error.details, check.article);
        }
      }
      return 'error';
    }
  }

  function start(reason: SaveReason, force: boolean): Promise<SaveOutcome> {
    if (readOnly.value) return Promise.resolve('blocked');
    if (saveState.value === 'conflict' && !force) {
      if (reason !== 'auto') conflictOpen.value = true;
      return Promise.resolve('conflict');
    }
    const run = runSave(reason, force);
    inflight = run;
    const release = () => {
      if (inflight === run) inflight = null;
    };
    run.then(release, release);
    return run;
  }

  /**
   * Saves now. At most one save is in flight: callers that arrive meanwhile share ONE follow-up save that starts
   * when the current one has finished and reads the latest state, so the revision is never reused and edits made
   * during a save are never lost.
   */
  function save(reason: SaveReason = 'manual', force = false): Promise<SaveOutcome> {
    autosave.cancel();
    if (!inflight) return start(reason, force);
    if (reason !== 'auto') queuedReason = reason;
    queuedForce ||= force;
    queued ??= inflight
      .then(
        () => undefined,
        () => undefined,
      )
      .then(() => {
        const next = { reason: queuedReason, force: queuedForce };
        queued = null;
        queuedReason = 'auto';
        queuedForce = false;
        return start(next.reason, next.force);
      });
    return queued;
  }

  const autosave = debounce(() => {
    if (autosaveEnabled.value && dirty.value && saveState.value !== 'conflict') void save('auto');
  }, options.autosaveDelay ?? 2500);

  watch([fieldsSig, articleSig], () => {
    if (autosaveEnabled.value && dirty.value) autosave();
  });

  // ── revision conflicts ────────────────────────────────────────────────
  async function fetchStored(): Promise<AdminPattern | null> {
    if (patternId.value === null) return null;
    try {
      return await client.call('adminGetPattern', { params: { id: patternId.value } });
    } catch {
      return null;
    }
  }

  async function openConflict(currentRevision: number | null = null) {
    conflict.value = { theirs: null, loading: true, failed: false, currentRevision };
    conflictOpen.value = true;
    const theirs = await fetchStored();
    conflict.value = { theirs, loading: false, failed: theirs === null, currentRevision };
  }

  /** Discards the local edit and loads the stored version. */
  async function reloadTheirs(): Promise<boolean> {
    const theirs = conflict.value?.theirs ?? (await fetchStored());
    if (!theirs) {
      conflict.value = {
        theirs: null,
        loading: false,
        failed: true,
        currentRevision: conflict.value?.currentRevision ?? null,
      };
      return false;
    }
    Object.assign(form, formFromPattern(theirs));
    revision.value = theirs.article.revision;
    meta.value = metaFromPattern(theirs);
    mergeMedia(theirs);
    snapshot.value = { fields: formToFields(form), contentSig: '' };
    snapshotPending = true;
    options.applyRemoteContent(theirs);
    lastSavedAt.value = Date.parse(theirs.updatedAt);
    conflict.value = null;
    conflictOpen.value = false;
    serverIssues.value = [];
    saveState.value = 'idle';
    return true;
  }

  /**
   * Overwrites the stored version with the local edit, on top of the stored revision: the next request carries
   * `expectedRevision = current` and `article.revision = current + 1`. The current revision comes from the 409
   * (`details[0].message`); only when that was unreadable is the stored pattern fetched. Explicit choice only.
   */
  async function keepMine(): Promise<SaveOutcome> {
    let current = conflict.value?.currentRevision ?? null;
    let theirs = conflict.value?.theirs ?? null;
    if (current === null) {
      theirs ??= await fetchStored();
      current = theirs?.article.revision ?? null;
    }
    if (current === null) {
      conflict.value = { theirs: null, loading: false, failed: true, currentRevision: null };
      return 'error';
    }
    revision.value = current;
    if (theirs) meta.value = metaFromPattern(theirs);
    saveState.value = 'idle';
    return save('manual', true);
  }

  function closeConflict() {
    conflictOpen.value = false;
  }

  /** Called after publish / unpublish / archive with the pattern the API returned. */
  function adoptStored(pattern: AdminPattern) {
    revision.value = pattern.article.revision;
    meta.value = metaFromPattern(pattern);
    mergeMedia(pattern);
    lastSavedAt.value = now();
  }

  return {
    form,
    patternId,
    revision,
    meta,
    isNew,
    readOnly,
    dirty,
    formIssues,
    showFormErrors,
    saveState,
    saveError,
    saveDetails,
    serverIssues,
    lastSavedAt,
    autosaveEnabled,
    conflict,
    conflictOpen,
    articleCheck,
    setSignature,
    setCheck,
    save,
    reloadTheirs,
    keepMine,
    closeConflict,
    showConflict: (currentRevision: number | null = null) => openConflict(currentRevision),
    adoptStored,
    /** Test and teardown hook. */
    dispose: () => {
      autosave.cancel();
    },
  };
}

export type PatternDraft = ReturnType<typeof usePatternDraft>;
