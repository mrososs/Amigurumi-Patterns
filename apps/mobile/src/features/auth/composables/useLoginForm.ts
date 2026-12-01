import { ref } from 'vue';
import { isApiClientError, useApiMutation } from '@amigurumi/api-client';
import { LoginRequestSchema } from '@amigurumi/contracts';
import { useSubmitGuard } from '../../../shared/components/useSubmitGuard.ts';
import { validateForm, serverFieldErrors, type FieldErrors } from './formErrors.ts';
import { useCompleteSignIn } from './useCompleteSignIn.ts';

type LoginField = 'email' | 'password';
const FIELDS: readonly LoginField[] = ['email', 'password'];

/** Sign-in form: contract validation, the `login` mutation, then the shared post-login navigation. */
export function useLoginForm() {
  const completeSignIn = useCompleteSignIn();
  const mutation = useApiMutation('login');

  const email = ref('');
  const password = ref('');
  const errors = ref<FieldErrors<LoginField>>({});
  /** Message key for a problem that belongs to the whole form (wrong credentials, network, …). */
  const formError = ref('');
  const guard = useSubmitGuard();
  const submitting = guard.running;

  async function perform(): Promise<void> {
    formError.value = '';
    const result = validateForm(
      LoginRequestSchema,
      { email: email.value.trim(), password: password.value },
      FIELDS,
    );
    if (!result.ok) {
      errors.value = result.errors;
      return;
    }
    errors.value = {};
    try {
      const response = await mutation.mutateAsync({ body: result.data });
      await completeSignIn(response.user);
    } catch (error) {
      if (!isApiClientError(error)) {
        formError.value = 'errors.unknown';
      } else if (error.code === 'unauthenticated') {
        formError.value = 'auth.errors.invalidCredentials';
      } else if (error.code === 'forbidden') {
        formError.value = 'auth.errors.suspended';
      } else if (error.code === 'validation_failed') {
        errors.value = serverFieldErrors(error, FIELDS);
        if (Object.keys(errors.value).length === 0) formError.value = 'auth.errors.generic';
      } else {
        formError.value = error.messageKey;
      }
    }
  }

  /** Ignored while a previous submit is still running (no duplicate requests). */
  function submit(): Promise<unknown> {
    return guard.run(perform);
  }

  return { email, password, errors, formError, submitting, submit };
}
