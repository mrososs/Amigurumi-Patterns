import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import { isApiClientError, useApiMutation } from '@amigurumi/api-client';
import { ForgotPasswordRequestSchema } from '@amigurumi/contracts';
import { validateForm, type FieldErrors } from './formErrors.ts';

/**
 * PROTOTYPE ONLY. A real reset token arrives by email as a deep link (`/auth/reset?token=…`). Because the
 * mock sends no email, the success state offers a button that opens the reset screen with this sample token
 * (the demo reader's token in the mock API: `MOCK_CREDENTIALS.resetToken`, checked by a test).
 */
export const PROTOTYPE_RESET_TOKEN = 'mock-reset-token-for-the-demo-reader-0001';

/** "Forgot password" form. The API always answers 200 so an account's existence is never revealed. */
export function useForgotForm() {
  const router = useRouter();
  const mutation = useApiMutation('forgotPassword');

  const email = ref('');
  const errors = ref<FieldErrors<'email'>>({});
  const formError = ref('');
  const sent = ref(false);
  const submitting = computed(() => mutation.isPending.value);

  async function submit(): Promise<void> {
    formError.value = '';
    const result = validateForm(ForgotPasswordRequestSchema, { email: email.value.trim() }, [
      'email',
    ]);
    if (!result.ok) {
      errors.value = result.errors;
      return;
    }
    errors.value = {};
    try {
      await mutation.mutateAsync({ body: result.data });
      email.value = result.data.email;
      sent.value = true;
    } catch (error) {
      formError.value = isApiClientError(error) ? error.messageKey : 'errors.unknown';
    }
  }

  async function openPrototypeReset(): Promise<void> {
    await router.push({ path: '/auth/reset', query: { token: PROTOTYPE_RESET_TOKEN } });
  }

  return { email, errors, formError, sent, submitting, submit, openPrototypeReset };
}
