import { computed, onBeforeUnmount, ref } from 'vue';
import { isApiClientError, useApiMutation } from '@amigurumi/api-client';
import { errorMessageKey } from './apiErrors.ts';
import { useLocale } from './useLocale.ts';
import { useToast } from './useToast.ts';

/** Wait after a successful request, so the reader does not ask again and again. */
export const RESEND_COOLDOWN_SECONDS = 60;
/** Wait after the API answered 429: its limit is per hour, so be patient. */
export const RESEND_RATE_LIMIT_SECONDS = 300;

/** A countdown in whole seconds. `start` restarts it; it stops by itself and on unmount. */
export function useCooldown() {
  const remaining = ref(0);
  let timer: ReturnType<typeof setInterval> | undefined;

  function stop(): void {
    if (timer) clearInterval(timer);
    timer = undefined;
  }
  function start(seconds: number): void {
    stop();
    remaining.value = seconds;
    timer = setInterval(() => {
      remaining.value -= 1;
      if (remaining.value <= 0) {
        remaining.value = 0;
        stop();
      }
    }, 1000);
  }
  onBeforeUnmount(stop);

  return { remaining, active: computed(() => remaining.value > 0), start };
}

/**
 * "Resend verification email". One request at a time, a cooldown after each answer, and a translated message
 * for every failure (429 included). It never claims the email has arrived: the API only queues it.
 */
export function useResendVerification() {
  const { t } = useLocale();
  const toast = useToast();
  const mutation = useApiMutation('resendVerification');
  const cooldown = useCooldown();
  const pending = computed(() => mutation.isPending.value);
  const disabled = computed(() => pending.value || cooldown.active.value);
  const failure = ref('');

  async function resend(): Promise<void> {
    if (disabled.value) return;
    failure.value = '';
    try {
      await mutation.mutateAsync({});
    } catch (error) {
      failure.value = errorMessageKey(error);
      toast(t(failure.value), 'error');
      if (isApiClientError(error) && error.code === 'rate_limited') {
        cooldown.start(RESEND_RATE_LIMIT_SECONDS);
      }
      return;
    }
    toast(t('auth.banner.sent'), 'success');
    cooldown.start(RESEND_COOLDOWN_SECONDS);
  }

  return { resend, pending, disabled, failure, remaining: cooldown.remaining };
}
