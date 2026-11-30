import { computed, ref, shallowRef } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  ApiClientError,
  isApiClientError,
  useApiMutation,
  useInvalidate,
} from '@amigurumi/api-client';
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

export interface UploadTarget {
  mediaId: string;
  uploadUrl: string;
  method: 'PUT';
  headers: Record<string, string>;
}

/** Sends the bytes to the one-time URL from step 1. Replaced in tests. */
export type FileUploader = (target: UploadTarget, file: File) => Promise<void>;

export const putToStorage: FileUploader = async (target, file) => {
  let response: Response;
  try {
    response = await fetch(target.uploadUrl, {
      method: target.method,
      headers: target.headers,
      body: file,
    });
  } catch {
    throw new ApiClientError({ code: 'network', status: 0 });
  }
  if (!response.ok) throw new ApiClientError({ code: 'unknown', status: response.status });
};

export type UploadStep = 'choose' | 'uploading' | 'details' | 'done';

export interface UploadOptions {
  /** Skip the real PUT. Defaults to prototype (mock) mode, where the upload URL is fake. */
  simulate?: boolean;
  uploader?: FileUploader;
}

/**
 * Three-step upload: 1) `adminCreateMediaUpload` asks for a one-time target, 2) the file is PUT to it,
 * 3) `adminCompleteMediaUpload` verifies it and stores alt text and licence.
 * In prototype mode step 2 is simulated and labelled as such, because the mock upload URL does not exist.
 */
export function useMediaUpload(options: UploadOptions = {}) {
  const { t } = useI18n();
  const errorText = useErrorText();
  const toast = useToast();
  const invalidate = useInvalidate();
  const simulated = options.simulate ?? env.apiMode === 'mock';
  const uploader = options.uploader ?? putToStorage;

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

  const busy = computed(() => createUpload.isPending.value || completeUpload.isPending.value);
  const stepNumber = computed(() => ({ choose: 1, uploading: 2, details: 3, done: 3 })[step.value]);

  function reset() {
    step.value = 'choose';
    file.value = null;
    target.value = null;
    meta.value = emptyMeta();
    metaErrors.value = {};
    error.value = null;
    progress.value = { requested: false, sent: false };
    asset.value = null;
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

  /** Steps 1 and 2. */
  async function upload(): Promise<boolean> {
    const chosen = file.value;
    if (!chosen) return false;
    error.value = null;
    step.value = 'uploading';
    progress.value = { requested: false, sent: false };
    try {
      const created = await createUpload.mutateAsync({ body: uploadRequest(chosen) });
      target.value = created;
      progress.value.requested = true;
      if (!simulated) await uploader(created, chosen);
      progress.value.sent = true;
      step.value = 'details';
      return true;
    } catch (failure) {
      error.value = errorText(failure);
      step.value = 'choose';
      return false;
    }
  }

  /** Step 3. */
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
      error.value = isApiClientError(failure) ? errorText(failure) : t('errors.unknown');
      return false;
    }
  }

  /** Leaving after step 2 keeps an undescribed photo in the library. Refresh so it shows up. */
  async function abandon() {
    if (target.value && step.value === 'details') await invalidate('adminListMedia');
  }

  function setMeta(next: MediaMeta) {
    meta.value = next;
  }

  return {
    simulated,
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
    reset,
    choose,
    upload,
    finish,
    abandon,
  };
}
