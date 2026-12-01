import { computed, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { isApiClientError, useApiMutation } from '@amigurumi/api-client';
import { ResetPasswordRequestSchema } from '@amigurumi/contracts';
import { useLocale } from '../../../shared/components/useLocale.ts';
import { useToast } from '../../../shared/components/useToast.ts';
import { useSubmitGuard } from '../../../shared/components/useSubmitGuard.ts';
import { serverFieldErrors, validateForm, type FieldErrors } from './formErrors.ts';
import { passwordStrength } from './passwordStrength.ts';

type ResetField = 'password' | 'confirm';

/** Reset form: the token comes from the emailed link (`?token=`); the new password is typed twice. */
export function useResetForm() {
  const route = useRoute();
  const router = useRouter();
  const toast = useToast();
  const { t } = useLocale();
  const mutation = useApiMutation('resetPassword');

  const token = computed(() => {
    const raw = route.query.token;
    const value = Array.isArray(raw) ? raw[0] : raw;
    return typeof value === 'string' ? value : '';
  });

  const password = ref('');
  const confirm = ref('');
  const errors = ref<FieldErrors<ResetField>>({});
  const formError = ref('');
  const guard = useSubmitGuard();
  const submitting = guard.running;
  const strength = computed(() => passwordStrength(password.value));
  const matches = computed(() => confirm.value.length > 0 && confirm.value === password.value);

  async function perform(): Promise<void> {
    formError.value = '';
    const result = validateForm(
      ResetPasswordRequestSchema,
      { token: token.value, password: password.value },
      ['password'],
    );
    const next: FieldErrors<ResetField> = result.ok ? {} : { ...result.errors };
    if (confirm.value !== password.value) next.confirm = 'auth.errors.mismatch';
    errors.value = next;
    if (!result.ok || next.confirm) return;

    try {
      await mutation.mutateAsync({ body: result.data });
      toast(t('auth.reset.done'), 'success');
      await router.replace('/auth/login');
    } catch (error) {
      if (isApiClientError(error) && (error.code === 'validation_failed' || error.status === 400)) {
        const fields = serverFieldErrors(error, ['password'] as const);
        if (fields.password) errors.value = { ...errors.value, password: fields.password };
        else formError.value = 'auth.errors.invalidToken';
      } else {
        formError.value = isApiClientError(error) ? error.messageKey : 'errors.unknown';
      }
    }
  }

  /** Ignored while a previous submit is still running (no duplicate requests). */
  function submit(): Promise<unknown> {
    return guard.run(perform);
  }

  return { token, password, confirm, errors, formError, submitting, strength, matches, submit };
}
