import { ref } from 'vue';
import { isApiClientError, useApiMutation } from '@amigurumi/api-client';
import { RegisterRequestSchema } from '@amigurumi/contracts';
import { usePreferencesStore } from '../../../stores/preferences.ts';
import { useSubmitGuard } from '../../../shared/components/useSubmitGuard.ts';
import { validateForm, serverFieldErrors, type FieldErrors } from './formErrors.ts';
import { useCompleteSignIn } from './useCompleteSignIn.ts';

type RegisterField = 'displayName' | 'email' | 'password' | 'acceptedTerms';
const FIELDS: readonly RegisterField[] = ['displayName', 'email', 'password', 'acceptedTerms'];

/** Sign-up form. The account is created in the language the reader is currently using. */
export function useRegisterForm() {
  const preferences = usePreferencesStore();
  const completeSignIn = useCompleteSignIn();
  const mutation = useApiMutation('register');

  const displayName = ref('');
  const email = ref('');
  const password = ref('');
  const acceptedTerms = ref(false);
  const errors = ref<FieldErrors<RegisterField>>({});
  const formError = ref('');
  const guard = useSubmitGuard();
  const submitting = guard.running;

  async function perform(): Promise<void> {
    formError.value = '';
    const result = validateForm(
      RegisterRequestSchema,
      {
        displayName: displayName.value.trim(),
        email: email.value.trim(),
        password: password.value,
        locale: preferences.locale,
        acceptedTerms: acceptedTerms.value,
      },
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
      } else if (error.code === 'conflict') {
        errors.value = { email: 'auth.errors.emailTaken' };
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

  return { displayName, email, password, acceptedTerms, errors, formError, submitting, submit };
}
