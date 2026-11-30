import { computed, ref, shallowRef } from 'vue';
import type { JSONContent } from '@tiptap/core';
import { isApiClientError, type ApiClient, type FieldIssue } from '@amigurumi/api-client';
import {
  buildChecklist,
  isBlocked,
  needsAcknowledgement,
  usedMediaIds,
  type ServerValidation,
} from '../model/checklist.ts';
import { issuesFromServer } from '../model/issues.ts';
import { conflictRevision, type PatternDraft } from './usePatternDraft.ts';
import { lookupLicences, type MediaRegistry } from './useMediaCatalog.ts';

export type PublishPhase = 'idle' | 'checking' | 'ready' | 'publishing' | 'unpublishing';
export type PublishErrorCode = 'content_unsafe' | 'not_saved' | 'failed';
export type LookupState = 'idle' | 'loading' | 'done' | 'failed';
export type LifecycleNotice = 'published' | 'scheduled' | 'unpublished' | 'archived' | 'restored';

export interface PublishError {
  code: PublishErrorCode;
  /** The API error code behind `failed` (`network`, `internal_error`, …), for the translated message. */
  apiCode: string | null;
  /** Server details, for example `{ path: 'media', message: '<id> licence is licence-check' }`. */
  details: readonly FieldIssue[];
}

export interface PublishFlowOptions {
  client: Pick<ApiClient, 'call'>;
  draft: PatternDraft;
  getArticleJson: () => JSONContent;
  /** Media the editor knows: delivery refs and licence status. Missing licences are looked up before publishing. */
  registry: MediaRegistry;
  now?: () => number;
  notify: (kind: LifecycleNotice) => void;
  /** A failed lifecycle action outside the dialog (unpublish, archive, restore). */
  notifyError?: (apiCode: string) => void;
}

/** `datetime-local` value (local time, no zone) to an ISO string with offset, or `null` if empty or invalid. */
export function scheduleToIso(local: string): string | null {
  if (local.trim() === '') return null;
  const date = new Date(local);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

const apiCodeOf = (error: unknown): string => (isApiClientError(error) ? error.code : 'unknown');

/**
 * Publish confirmation (screen 04b) and the other lifecycle actions (unpublish, archive, restore).
 * Runs the pre-publish checklist, resolves the licence of every media asset the pattern uses, validates the article
 * on the server, saves pending edits, then publishes (or schedules) with `expectedRevision`.
 * A failure is always reported, never turned into a success.
 */
export function usePublishFlow(options: PublishFlowOptions) {
  const { client, draft, registry } = options;
  const now = options.now ?? Date.now;

  const open = ref(false);
  const phase = ref<PublishPhase>('idle');
  const server = shallowRef<ServerValidation | null>(null);
  const serverFailed = ref(false);
  const lookup = ref<LookupState>('idle');
  const error = shallowRef<PublishError | null>(null);
  const scheduleOn = ref(false);
  const scheduleLocal = ref('');
  /** The author ticked "I understand" for images whose licence is unconfirmed or unknown. */
  const licenceAck = ref(false);
  const lifecycleBusy = ref(false);

  const scheduledIso = computed(() =>
    scheduleOn.value ? scheduleToIso(scheduleLocal.value) : null,
  );
  const scheduleInvalid = computed(
    () =>
      scheduleOn.value && (scheduledIso.value === null || Date.parse(scheduledIso.value) <= now()),
  );

  const checklist = computed(() => {
    const check = draft.articleCheck.value;
    return check
      ? buildChecklist({
          form: draft.form,
          articleJson: options.getArticleJson(),
          check,
          licenseById: registry.licenses.value,
          server: server.value,
          serverFailed: serverFailed.value,
        })
      : [];
  });
  const licenceWarning = computed(() => needsAcknowledgement(checklist.value));
  const blocked = computed(
    () =>
      isBlocked(checklist.value, licenceAck.value) ||
      scheduleInvalid.value ||
      lookup.value === 'loading',
  );
  const busy = computed(
    () => phase.value === 'publishing' || phase.value === 'unpublishing' || lifecycleBusy.value,
  );

  async function validateOnServer() {
    const check = draft.articleCheck.value;
    server.value = null;
    serverFailed.value = false;
    if (!check || !check.valid) return;
    try {
      const result = await client.call('adminValidateArticle', {
        body: { article: check.article },
      });
      server.value = {
        valid: result.valid,
        errors: result.errors,
        issues: issuesFromServer(result.errors, check.article),
      };
    } catch {
      // The API enforces the same rules on publish; the dialog says the pre-check could not run.
      serverFailed.value = true;
    }
  }

  async function resolveLicences() {
    lookup.value = 'loading';
    const ids = usedMediaIds(draft.form, options.getArticleJson());
    const result = await lookupLicences(client, registry, ids);
    lookup.value = result.failed ? 'failed' : 'done';
  }

  async function runChecks() {
    phase.value = 'checking';
    await Promise.all([validateOnServer(), resolveLicences()]);
    phase.value = 'ready';
  }

  async function show() {
    open.value = true;
    error.value = null;
    licenceAck.value = false;
    await runChecks();
  }

  /** Re-runs the server check and the licence lookup (after a failure). */
  async function recheck() {
    error.value = null;
    await runChecks();
  }

  function close() {
    if (busy.value) return;
    open.value = false;
    phase.value = 'idle';
    error.value = null;
  }

  /** Saves pending edits first, so what is published is what the author sees. */
  async function saveFirst(): Promise<'ok' | 'conflict' | 'failed'> {
    if (!draft.isNew.value && !draft.dirty.value) return 'ok';
    const outcome = await draft.save('publish');
    if (outcome === 'conflict') return 'conflict';
    return outcome === 'saved' || outcome === 'none' ? 'ok' : 'failed';
  }

  async function onRevisionConflict(caught: unknown) {
    open.value = false;
    phase.value = 'idle';
    draft.saveState.value = 'conflict';
    await draft.showConflict(conflictRevision(caught));
  }

  async function confirm(): Promise<boolean> {
    if (blocked.value || busy.value) return false;
    error.value = null;
    phase.value = 'publishing';
    try {
      const saved = await saveFirst();
      if (saved === 'conflict') {
        // The conflict dialog takes over; nothing is published.
        open.value = false;
        phase.value = 'idle';
        return false;
      }
      const id = draft.patternId.value;
      if (saved === 'failed' || id === null) {
        error.value = {
          code: 'not_saved',
          apiCode: draft.saveError.value,
          details: draft.saveDetails.value,
        };
        phase.value = 'ready';
        return false;
      }
      const scheduledFor = scheduledIso.value;
      const published = await client.call('adminPublishPattern', {
        params: { id },
        body: {
          expectedRevision: draft.revision.value,
          ...(scheduledFor ? { scheduledFor } : {}),
        },
      });
      draft.adoptStored(published);
      options.notify(scheduledFor ? 'scheduled' : 'published');
      open.value = false;
      phase.value = 'idle';
      return true;
    } catch (caught) {
      phase.value = 'ready';
      if (isApiClientError(caught) && caught.code === 'revision_conflict') {
        await onRevisionConflict(caught);
        return false;
      }
      error.value = {
        code:
          isApiClientError(caught) && caught.code === 'content_unsafe'
            ? 'content_unsafe'
            : 'failed',
        apiCode: apiCodeOf(caught),
        details: isApiClientError(caught) ? caught.details : [],
      };
      return false;
    }
  }

  /** Runs one lifecycle call; reports a failure as a toast and returns false. */
  async function lifecycle(
    run: () => Promise<Parameters<PatternDraft['adoptStored']>[0]>,
    notice: LifecycleNotice,
  ): Promise<boolean> {
    if (busy.value || draft.patternId.value === null) return false;
    lifecycleBusy.value = true;
    try {
      draft.adoptStored(await run());
      options.notify(notice);
      return true;
    } catch (caught) {
      options.notifyError?.(apiCodeOf(caught));
      return false;
    } finally {
      lifecycleBusy.value = false;
    }
  }

  async function unpublish(): Promise<boolean> {
    const id = draft.patternId.value;
    if (id === null) return false;
    return lifecycle(() => client.call('adminUnpublishPattern', { params: { id } }), 'unpublished');
  }

  /**
   * Archive: hidden from readers like a draft, kept with its history and readers' notes. Pending edits are saved
   * first (an archived pattern is read-only, so an unsaved edit would be stranded).
   */
  async function archive(): Promise<boolean> {
    const id = draft.patternId.value;
    if (id === null || busy.value) return false;
    lifecycleBusy.value = true;
    try {
      const saved = await saveFirst();
      if (saved === 'conflict') return false;
      if (saved === 'failed') {
        options.notifyError?.(draft.saveError.value ?? 'unknown');
        return false;
      }
    } finally {
      lifecycleBusy.value = false;
    }
    return lifecycle(() => client.call('adminArchivePattern', { params: { id } }), 'archived');
  }

  /** Restore an archived pattern to a draft (the contract's "return to draft" operation). */
  async function restore(): Promise<boolean> {
    const id = draft.patternId.value;
    if (id === null) return false;
    return lifecycle(() => client.call('adminUnpublishPattern', { params: { id } }), 'restored');
  }

  return {
    open,
    phase,
    server,
    serverFailed,
    lookup,
    error,
    scheduleOn,
    scheduleLocal,
    scheduleInvalid,
    licenceAck,
    licenceWarning,
    checklist,
    blocked,
    busy,
    lifecycleBusy,
    show,
    recheck,
    close,
    confirm,
    unpublish,
    archive,
    restore,
  };
}

export type PublishFlow = ReturnType<typeof usePublishFlow>;
