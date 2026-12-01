import { computed, ref, watch } from 'vue';
import { isApiClientError, useApiMutation, useInvalidate } from '@amigurumi/api-client';
import { UpdateProfileRequestSchema } from '@amigurumi/contracts';
import type { LocaleCode } from '@amigurumi/localization';
import { useBack } from '../../../shared/components/useBack.ts';
import { useLocale } from '../../../shared/components/useLocale.ts';
import { useToast } from '../../../shared/components/useToast.ts';
import { useSessionStore } from '../../../stores/session.ts';
import { useSubmitGuard } from '../../../shared/components/useSubmitGuard.ts';

/** Edit-profile form: display name and preferred content language, validated with the contract schema. */
export function useEditProfile() {
  const session = useSessionStore();
  const goBack = useBack('/tabs/profile');
  const invalidate = useInvalidate();
  const toast = useToast();
  const { t } = useLocale();
  const mutation = useApiMutation('updateMe');

  const displayName = ref(session.user?.displayName ?? '');
  const contentLocale = ref<LocaleCode>(session.user?.locale ?? 'ar');
  watch(
    () => session.user,
    (user) => {
      if (user && displayName.value === '') displayName.value = user.displayName;
      if (user) contentLocale.value = user.locale;
    },
  );

  const nameError = ref('');
  const formError = ref('');
  const guard = useSubmitGuard();
  const saving = guard.running;
  const dirty = computed(
    () =>
      displayName.value.trim() !== (session.user?.displayName ?? '') ||
      contentLocale.value !== (session.user?.locale ?? contentLocale.value),
  );

  async function perform(): Promise<void> {
    nameError.value = '';
    formError.value = '';
    const candidate = { displayName: displayName.value.trim(), locale: contentLocale.value };
    const parsed = UpdateProfileRequestSchema.safeParse(candidate);
    if (!parsed.success) {
      nameError.value =
        candidate.displayName.length === 0 ? 'auth.errors.nameRequired' : 'auth.errors.nameLong';
      return;
    }
    try {
      const user = await mutation.mutateAsync({ body: parsed.data });
      session.setUser(user);
      await invalidate('getMe');
      toast(t('profile.editProfile.saved'), 'success');
      goBack();
    } catch (error) {
      if (isApiClientError(error) && error.issueFor('displayName') !== undefined) {
        nameError.value = 'auth.errors.nameRequired';
      } else {
        formError.value = isApiClientError(error) ? error.messageKey : 'errors.unknown';
      }
    }
  }

  /** Ignored while a previous save is still running (no duplicate requests). */
  function save(): Promise<unknown> {
    return guard.run(perform);
  }

  return { displayName, contentLocale, nameError, formError, saving, dirty, save };
}
