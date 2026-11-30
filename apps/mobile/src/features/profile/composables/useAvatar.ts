import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { isApiClientError, useApiClient, useApiMutation } from '@amigurumi/api-client';
import { UserSchema } from '@amigurumi/contracts';
import { useLocale } from '../../../shared/components/useLocale.ts';
import { useToast } from '../../../shared/components/useToast.ts';
import { useSessionStore } from '../../../stores/session.ts';

export const AVATAR_MAX_BYTES = 2 * 1024 * 1024;
export const AVATAR_TYPES: readonly string[] = ['image/jpeg', 'image/png', 'image/webp'];
/** For `<input type="file" accept>`. */
export const AVATAR_ACCEPT = AVATAR_TYPES.join(',');

export type AvatarProblem = 'type' | 'tooLarge' | 'empty';

/** Checks a chosen file on the device before anything is uploaded. */
export function validateAvatarFile(file: { type: string; size: number }): AvatarProblem | null {
  if (!AVATAR_TYPES.includes(file.type)) return 'type';
  if (file.size === 0) return 'empty';
  if (file.size > AVATAR_MAX_BYTES) return 'tooLarge';
  return null;
}

/** Message key for a failed upload or removal. Each status the API documents has its own wording. */
export function avatarErrorKey(error: unknown): string {
  if (isApiClientError(error)) {
    if (error.code === 'payload_too_large') return 'profile.avatar.errors.serverTooLarge';
    if (error.code === 'unsupported_media_type') return 'profile.avatar.errors.serverType';
    if (error.code === 'content_unsafe') return 'profile.avatar.errors.serverInvalid';
    return error.messageKey;
  }
  return 'errors.unknown';
}

export type AvatarStatus = 'idle' | 'loading' | 'ready' | 'none' | 'error';

/**
 * The signed-in reader's own avatar. The bytes need the bearer token, so they are fetched with `callRaw` and shown
 * through an object URL (revoked whenever it changes and when the screen goes away). A missing avatar (404, or no
 * `avatarMediaId`) simply means "show initials".
 */
export function useAvatar() {
  const client = useApiClient();
  const session = useSessionStore();
  const toast = useToast();
  const { t } = useLocale();
  const removeMutation = useApiMutation('deleteMyAvatar');

  const url = ref<string | null>(null);
  const status = ref<AvatarStatus>('idle');
  const busy = ref<'upload' | 'remove' | null>(null);
  /** Message key for the last problem, shown inline under the picture. */
  const problem = ref('');
  let generation = 0;

  function setUrl(next: string | null): void {
    if (url.value) URL.revokeObjectURL(url.value);
    url.value = next;
  }

  async function load(): Promise<void> {
    generation += 1;
    const mine = generation;
    if (!session.isSignedIn || session.user?.avatarMediaId == null) {
      setUrl(null);
      status.value = 'none';
      return;
    }
    status.value = 'loading';
    try {
      const result = await client.callRaw('getMyAvatar');
      if (mine !== generation) return;
      if (result.blob) {
        setUrl(URL.createObjectURL(result.blob));
        status.value = 'ready';
      } else {
        setUrl(null);
        status.value = 'none';
      }
    } catch (error) {
      if (mine !== generation) return;
      setUrl(null);
      status.value = isApiClientError(error) && error.status === 404 ? 'none' : 'error';
    }
  }

  watch(
    () => session.user?.avatarMediaId ?? null,
    () => void load(),
    { immediate: true },
  );
  onBeforeUnmount(() => {
    generation += 1;
    setUrl(null);
  });

  /** Validates, uploads and shows the new picture. Ignored while another upload or removal is running. */
  async function upload(file: File): Promise<boolean> {
    if (busy.value) return false;
    problem.value = '';
    const invalid = validateAvatarFile(file);
    if (invalid) {
      problem.value = `profile.avatar.errors.${invalid}`;
      return false;
    }
    busy.value = 'upload';
    try {
      const result = await client.callRaw('uploadMyAvatar', { upload: file });
      const parsed = UserSchema.safeParse(result.json);
      if (!parsed.success)
        throw new Error('uploadMyAvatar answered with something that is not a user');
      const before = session.user?.avatarMediaId ?? null;
      session.setUser(parsed.data);
      toast(t('profile.avatar.uploaded'), 'success');
      // A new media id triggers the watcher above; the same id (picture replaced in place) needs a manual reload.
      if ((parsed.data.avatarMediaId ?? null) === before) await load();
      return true;
    } catch (error) {
      problem.value = avatarErrorKey(error);
      return false;
    } finally {
      busy.value = null;
    }
  }

  async function remove(): Promise<boolean> {
    if (busy.value) return false;
    problem.value = '';
    busy.value = 'remove';
    try {
      const user = await removeMutation.mutateAsync({});
      session.setUser(user);
      generation += 1;
      setUrl(null);
      status.value = 'none';
      toast(t('profile.avatar.removed'), 'success');
      return true;
    } catch (error) {
      problem.value = avatarErrorKey(error);
      return false;
    } finally {
      busy.value = null;
    }
  }

  return {
    url,
    status,
    busy,
    problem,
    hasAvatar: computed(() => status.value === 'ready' || session.user?.avatarMediaId != null),
    upload,
    remove,
    reload: load,
  };
}
