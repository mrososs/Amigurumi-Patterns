import { computed, reactive, ref } from 'vue';
import { isApiClientError, useApiMutation } from '@amigurumi/api-client';
import { useErrorText } from '../../../shared/composables/useErrorText.ts';
import {
  passwordStrength,
  validatePasswordChange,
  type PasswordField,
  type PasswordForm,
  type PasswordIssue,
} from '../model.ts';

export type PasswordFieldError = PasswordIssue | 'currentWrong' | 'rejected';

/**
 * Change the signed-in admin's own password. Passwords live only in these refs: they are cleared after every attempt,
 * never written to storage and never logged.
 */
export function useChangePassword() {
  const errorText = useErrorText();
  const mutation = useApiMutation('adminChangePassword');

  const form = reactive<PasswordForm>({ current: '', next: '', confirm: '' });
  const errors = ref<Partial<Record<PasswordField, PasswordFieldError>>>({});
  const formError = ref<string | null>(null);
  const succeeded = ref(false);

  const strength = computed(() => passwordStrength(form.next));

  function clearSecrets() {
    form.current = '';
    form.next = '';
    form.confirm = '';
  }

  async function submit(): Promise<boolean> {
    formError.value = null;
    succeeded.value = false;
    errors.value = validatePasswordChange(form);
    if (Object.keys(errors.value).length > 0) return false;
    try {
      await mutation.mutateAsync({
        body: { currentPassword: form.current, newPassword: form.next },
      });
      clearSecrets();
      succeeded.value = true;
      return true;
    } catch (failure) {
      const next: Partial<Record<PasswordField, PasswordFieldError>> = {};
      if (isApiClientError(failure) && failure.status === 400) {
        // Field problems come back in `details`; their English text is not shown, our own translations are.
        if (failure.issueFor('currentPassword') !== undefined) next.current = 'currentWrong';
        if (failure.issueFor('newPassword') !== undefined) next.next = 'rejected';
      }
      errors.value = next;
      if (Object.keys(next).length === 0) formError.value = errorText(failure);
      // Never leave a password sitting in a field after a failed attempt.
      form.current = '';
      form.confirm = '';
      return false;
    }
  }

  return {
    form,
    errors,
    formError,
    succeeded,
    strength,
    submitting: mutation.isPending,
    submit,
  };
}
