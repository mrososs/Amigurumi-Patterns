import { reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { AdminLoginRequestSchema } from '@amigurumi/contracts';
import { isApiClientError, useApiMutation } from '@amigurumi/api-client';
import { useAdminSessionStore } from '../../../stores/session.ts';

/** Only same-origin paths are valid redirect targets (blocks `//evil.test` and absolute URLs). */
export function safeRedirect(value: unknown, fallback = '/overview'): string {
  if (typeof value !== 'string') return fallback;
  if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return fallback;
  if (value.startsWith('/login')) return fallback;
  return value;
}

/**
 * Seconds to wait before the next attempt, when the API client reports a `Retry-After` value on the error
 * (`retryAfterSeconds`). Returns null when it does not.
 */
export function retryAfterSeconds(error: unknown): number | null {
  if (typeof error !== 'object' || error === null) return null;
  const value = (error as { retryAfterSeconds?: unknown }).retryAfterSeconds;
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.ceil(value) : null;
}

export type LoginField = 'email' | 'password';

export function useAdminLogin() {
  const { t } = useI18n();
  const router = useRouter();
  const route = useRoute();
  const session = useAdminSessionStore();
  const mutation = useApiMutation('adminLogin');

  const email = ref('');
  const password = ref('');
  const fieldErrors = reactive<Partial<Record<LoginField, string>>>({});
  const formError = ref<string | null>(null);

  function validate(): boolean {
    fieldErrors.email = undefined;
    fieldErrors.password = undefined;
    const parsed = AdminLoginRequestSchema.safeParse({
      email: email.value.trim(),
      password: password.value,
    });
    if (parsed.success) return true;
    for (const issue of parsed.error.issues) {
      const field = issue.path[0];
      if (field === 'email') fieldErrors.email = t('adminMisc.login.invalidEmail');
      if (field === 'password') fieldErrors.password = t('adminMisc.login.required');
    }
    return false;
  }

  /**
   * Distinguishes wrong credentials (401), too many attempts (429, with the wait when the client reports it),
   * a refused origin / CSRF check (403), no connection, and server trouble (5xx).
   */
  function messageFor(error: unknown): string {
    if (!isApiClientError(error)) return t('adminMisc.login.failed');
    if (error.code === 'network') return t('adminMisc.login.network');
    if (error.status === 401) return t('adminMisc.login.invalidCredentials');
    if (error.status === 429 || error.code === 'rate_limited') {
      const wait = retryAfterSeconds(error);
      if (wait === null) return t('adminMisc.login.locked');
      return wait >= 90
        ? t('adminMisc.login.lockedFor', { minutes: Math.ceil(wait / 60) })
        : t('adminMisc.login.lockedForSeconds', { seconds: wait });
    }
    if (error.status === 403 || error.code === 'forbidden') return t('adminMisc.login.forbidden');
    if (error.status >= 500) return t('adminMisc.login.serverError');
    return t('adminMisc.login.failed');
  }

  async function submit(): Promise<boolean> {
    formError.value = null;
    if (!validate()) return false;
    try {
      const result = await mutation.mutateAsync({
        body: { email: email.value.trim(), password: password.value },
      });
      session.setAdmin(result.admin);
      password.value = '';
      await router.replace(safeRedirect(route.query.redirect));
      return true;
    } catch (error) {
      password.value = '';
      formError.value = messageFor(error);
      return false;
    }
  }

  function fill(credentials: { email: string; password: string }) {
    email.value = credentials.email;
    password.value = credentials.password;
    fieldErrors.email = undefined;
    fieldErrors.password = undefined;
    formError.value = null;
  }

  return {
    email,
    password,
    fieldErrors,
    formError,
    submitting: mutation.isPending,
    submit,
    fill,
  };
}
