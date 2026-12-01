import { computed, ref, shallowRef } from 'vue';
import { useI18n } from 'vue-i18n';
import { isApiClientError, useApiMutation, useInvalidate } from '@amigurumi/api-client';
import type { MediaAsset } from '@amigurumi/contracts';
import { useErrorText } from '../../../shared/composables/useErrorText.ts';
import { useToast } from '../../../shared/composables/useToast.ts';
import { env } from '../../../app/env.ts';
import {
  emptyMeta,
  fileProblem,
  metaToRequest,
  uploadRequest,
  validateMeta,
  type MediaMeta,
  type MetaErrors,
} from '../model.ts';
import { defaultUploader, isAbort, type FileUploader, type UploadTarget } from '../storage.ts';

export type UploadStep = 'choose' | 'uploading' | 'details' | 'done';

export interface UploadOptions {
  /** Sends the bytes. Defaults to the real PUT (or the mock backend's helper in prototype mode). */
  uploader?: FileUploader;
}

/**
 * Three-step upload against the real contract:
 *  1. `adminCreateMediaUpload` asks for a one-time target (signed URL + headers),
 *  2. the bytes are PUT to that URL with those headers and no cookie,
 *  3. `adminCompleteMediaUpload` verifies the file and stores alt text and licence.
 * Nothing is reported as uploaded unless the server said so; every failure is translated and can be retried.
 */
export function useMediaUpload(options: UploadOptions = {}) {
  const { t } = useI18n();
  const errorText = useErrorText();
  const toast = useToast();
  const invalidate = useInvalidate();
  /** Only prototype mode shows the "mock storage" label. */
  const prototype = env.apiMode === 'mock';
  const uploader = options.uploader ?? defaultUploader();

  const createUpload = useApiMutation('adminCreateMediaUpload');
  const completeUpload = useApiMutation('adminCompleteMediaUpload');

  const step = ref<UploadStep>('choose');
  const file = shallowRef<File | null>(null);
  const target = ref<UploadTarget | null>(null);
  const meta = ref<MediaMeta>(emptyMeta());
  const metaErrors = ref<MetaErrors>({});
  const error = ref<string | null>(null);
  const progress = ref({ requested: false, sent: false });
  const asset = ref<MediaAsset | null>(null);
  const sending = ref(false);
  let controller: AbortController | null = null;

  const busy = computed(
    () => sending.value || createUpload.isPending.value || completeUpload.isPending.value,
  );
  const stepNumber = computed(() => ({ choose: 1, uploading: 2, details: 3, done: 3 })[step.value]);

  function reset() {
    controller?.abort();
    controller = null;
    step.value = 'choose';
    file.value = null;
    target.value = null;
    meta.value = emptyMeta();
    metaErrors.value = {};
    error.value = null;
    progress.value = { requested: false, sent: false };
    asset.value = null;
    sending.value = false;
  }

  function choose(next: File | null) {
    error.value = null;
    file.value = null;
    if (!next) return;
    const problem = fileProblem(next);
    if (problem) {
      error.value = t(`adminMedia.uploadFlow.${problem}`);
      return;
    }
    file.value = next;
  }

  /** Translates what the upload endpoints answer; the server's English text is never shown. */
  function messageFor(failure: unknown): string {
    if (isApiClientError(failure)) {
      if (failure.code === 'network') return t('adminMedia.uploadFlow.network');
      if (failure.status === 403) return t('adminMedia.uploadFlow.forbidden');
      if (failure.status === 413) return t('adminMedia.uploadFlow.tooLargeServer');
      if (failure.status === 415) return t('adminMedia.uploadFlow.unsupported');
      if (failure.status === 422) return t('adminMedia.uploadFlow.invalid');
    }
    return errorText(failure);
  }

  /** Steps 1 and 2. Starting again always asks for a fresh target, so an expired signature is never reused. */
  async function upload(): Promise<boolean> {
    const chosen = file.value;
    if (!chosen) return false;
    error.value = null;
    target.value = null;
    step.value = 'uploading';
    progress.value = { requested: false, sent: false };
    controller = new AbortController();
    const { signal } = controller;
    try {
      const created = await createUpload.mutateAsync({ body: uploadRequest(chosen) });
      target.value = created;
      progress.value.requested = true;
      sending.value = true;
      await uploader(created, chosen, { signal });
      progress.value.sent = true;
      step.value = 'details';
      return true;
    } catch (failure) {
      error.value = isAbort(failure)
        ? t('adminMedia.uploadFlow.cancelledUpload')
        : messageFor(failure);
      step.value = 'choose';
      return false;
    } finally {
      sending.value = false;
      controller = null;
    }
  }

  /** Stops an upload in flight. The person lands back on step 1 with a note. */
  function cancel() {
    controller?.abort();
  }

  /** Step 3. A rejected verification (422) keeps the form so alt text is not lost; the file can be replaced. */
  async function finish(): Promise<boolean> {
    const current = target.value;
    if (!current) return false;
    metaErrors.value = validateMeta(meta.value);
    if (Object.keys(metaErrors.value).length > 0) return false;
    error.value = null;
    try {
      asset.value = await completeUpload.mutateAsync({
        params: { id: current.mediaId },
        body: metaToRequest(meta.value),
      });
      step.value = 'done';
      toast.success(t('adminMedia.uploadFlow.done'));
      await invalidate('adminListMedia');
      return true;
    } catch (failure) {
      error.value = messageFor(failure);
      return false;
    }
  }

  /** Back to step 1 with the same metadata kept, to choose a different file. */
  function chooseAnother() {
    const keep = meta.value;
    reset();
    meta.value = keep;
  }

  /** Leaving after step 2 keeps an undescribed photo in the library. Refresh so it shows up. */
  async function abandon() {
    cancel();
    if (target.value && step.value === 'details') await invalidate('adminListMedia');
  }

  function setMeta(next: MediaMeta) {
    meta.value = next;
  }

  return {
    prototype,
    setMeta,
    step,
    stepNumber,
    file,
    target,
    meta,
    metaErrors,
    error,
    progress,
    asset,
    busy,
    sending,
    reset,
    choose,
    chooseAnother,
    upload,
    cancel,
    finish,
    abandon,
  };
}
