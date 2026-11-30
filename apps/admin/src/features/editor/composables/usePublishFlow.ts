import { computed, ref, shallowRef, type Ref } from 'vue';
import type { JSONContent } from '@tiptap/core';
import { isApiClientError, type ApiClient } from '@amigurumi/api-client';
import type { LicenseStatus } from '@amigurumi/contracts';
import { buildChecklist, isBlocked, type ServerValidation } from '../model/checklist.ts';
import type { PatternDraft } from './usePatternDraft.ts';

export type PublishPhase = 'idle' | 'checking' | 'ready' | 'publishing' | 'unpublishing';
export type PublishErrorCode = 'content_unsafe' | 'not_saved' | 'failed';

export interface PublishFlowOptions {
  client: Pick<ApiClient, 'call'>;
  draft: PatternDraft;
  getArticleJson: () => JSONContent;
  licenseById: Ref<Record<string, LicenseStatus>>;
  now?: () => number;
  notify: (kind: 'published' | 'scheduled' | 'unpublished') => void;
}

/** `datetime-local` value (local time, no zone) to an ISO string with offset, or `null` if empty or invalid. */
export function scheduleToIso(local: string): string | null {
  if (local.trim() === '') return null;
  const date = new Date(local);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/**
 * Publish confirmation (screen 04b). Runs the pre-publish checklist, validates the article on the server,
 * saves pending edits, then publishes (or schedules) with `expectedRevision`.
 */
export function usePublishFlow(options: PublishFlowOptions) {
  const { client, draft } = options;
  const now = options.now ?? Date.now;

  const open = ref(false);
  const phase = ref<PublishPhase>('idle');
  const server = shallowRef<ServerValidation | null>(null);
  const error = ref<{ code: PublishErrorCode; message: string } | null>(null);
  const scheduleOn = ref(false);
  const scheduleLocal = ref('');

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
          licenseById: options.licenseById.value,
          server: server.value,
        })
      : [];
  });
  const blocked = computed(() => isBlocked(checklist.value) || scheduleInvalid.value);
  const busy = computed(() => phase.value === 'publishing' || phase.value === 'unpublishing');

  async function validateOnServer() {
    const check = draft.articleCheck.value;
    server.value = null;
    if (!check || !check.valid) return;
    try {
      const result = await client.call('adminValidateArticle', {
        body: { article: check.article },
      });
      server.value = { valid: result.valid, errors: result.errors };
    } catch {
      // The API enforces the same rules on publish; a failed pre-check must not hide the dialog.
      server.value = null;
    }
  }

  async function show() {
    open.value = true;
    error.value = null;
    phase.value = 'checking';
    await validateOnServer();
    phase.value = 'ready';
  }

  function close() {
    if (busy.value) return;
    open.value = false;
    phase.value = 'idle';
    error.value = null;
  }

  async function confirm(): Promise<boolean> {
    if (blocked.value || busy.value) return false;
    error.value = null;
    phase.value = 'publishing';
    try {
      if (draft.isNew.value || draft.dirty.value) {
        const outcome = await draft.save('publish');
        if (outcome === 'conflict') {
          // The conflict dialog takes over; nothing is published.
          open.value = false;
          phase.value = 'idle';
          return false;
        }
        if (outcome !== 'saved' && outcome !== 'none') {
          error.value = { code: 'not_saved', message: '' };
          phase.value = 'ready';
          return false;
        }
      }
      const id = draft.patternId.value;
      if (id === null) {
        error.value = { code: 'not_saved', message: '' };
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
        open.value = false;
        phase.value = 'idle';
        draft.saveState.value = 'conflict';
        await draft.showConflict();
        return false;
      }
      error.value = {
        code:
          isApiClientError(caught) && caught.code === 'content_unsafe'
            ? 'content_unsafe'
            : 'failed',
        message: isApiClientError(caught) ? caught.message : '',
      };
      return false;
    }
  }

  async function unpublish(): Promise<boolean> {
    const id = draft.patternId.value;
    if (id === null || busy.value) return false;
    phase.value = 'unpublishing';
    try {
      const pattern = await client.call('adminUnpublishPattern', { params: { id } });
      draft.adoptStored(pattern);
      options.notify('unpublished');
      return true;
    } catch {
      error.value = { code: 'failed', message: '' };
      return false;
    } finally {
      phase.value = 'idle';
    }
  }

  return {
    open,
    phase,
    server,
    error,
    scheduleOn,
    scheduleLocal,
    scheduleInvalid,
    checklist,
    blocked,
    busy,
    show,
    close,
    confirm,
    unpublish,
  };
}

export type PublishFlow = ReturnType<typeof usePublishFlow>;
