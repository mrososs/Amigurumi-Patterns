import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  isApiClientError,
  useApiMutation,
  useApiQuery,
  useInvalidate,
  type CallOutput,
} from '@amigurumi/api-client';
import { useErrorText } from '../../../shared/composables/useErrorText.ts';
import { useToast } from '../../../shared/composables/useToast.ts';
import {
  emptyCompose,
  toBroadcastInput,
  validateCompose,
  type ComposeError,
  type ComposeForm,
  type ComposeIntent,
} from '../model.ts';

export type Broadcast = CallOutput<'adminListBroadcasts'>['items'][number];
export type ComposeErrors = Partial<Record<'title' | 'body' | 'scheduleAt', ComposeError>>;

/** Broadcast history plus the compose form's actions: save draft, schedule, send now, cancel. */
export function useBroadcasts() {
  const { t } = useI18n();
  const errorText = useErrorText();
  const toast = useToast();
  const invalidate = useInvalidate();

  const history = useApiQuery('adminListBroadcasts', { query: { page: 1, pageSize: 100 } });
  const publishedPatterns = useApiQuery('adminListPatterns', {
    query: { status: 'published', pageSize: 100, sort: 'title' },
  });

  const createBroadcast = useApiMutation('adminCreateBroadcast');
  const sendBroadcast = useApiMutation('adminSendBroadcast');
  const cancelBroadcast = useApiMutation('adminCancelBroadcast');

  const form = ref<ComposeForm>(emptyCompose());
  const errors = ref<ComposeErrors>({});
  const formError = ref<string | null>(null);

  const items = computed<Broadcast[]>(() => history.data.value?.items ?? []);
  const patterns = computed(() => publishedPatterns.data.value?.items ?? []);

  const busy = computed(
    () =>
      createBroadcast.isPending.value ||
      sendBroadcast.isPending.value ||
      cancelBroadcast.isPending.value,
  );

  async function submit(intent: ComposeIntent): Promise<boolean> {
    formError.value = null;
    errors.value = validateCompose(form.value, intent);
    if (Object.keys(errors.value).length > 0) return false;

    try {
      const created = await createBroadcast.mutateAsync({
        body: toBroadcastInput(form.value, intent),
      });
      if (intent === 'send') await sendBroadcast.mutateAsync({ params: { id: created.id } });
      toast.success(
        t(
          intent === 'send'
            ? 'adminMisc.notifications.compose.sent'
            : intent === 'schedule'
              ? 'adminMisc.notifications.compose.scheduled'
              : 'adminMisc.notifications.compose.draftSaved',
        ),
      );
      form.value = emptyCompose();
      errors.value = {};
      await invalidate('adminListBroadcasts');
      return true;
    } catch (failure) {
      formError.value = errorText(failure);
      // The draft may exist even though sending failed: show it in the history.
      await invalidate('adminListBroadcasts');
      return false;
    }
  }

  async function sendExisting(broadcast: Broadcast): Promise<boolean> {
    try {
      await sendBroadcast.mutateAsync({ params: { id: broadcast.id } });
      toast.success(t('adminMisc.notifications.compose.sent'));
      await invalidate('adminListBroadcasts');
      return true;
    } catch (failure) {
      toast.error(errorText(failure));
      return false;
    }
  }

  const cancelTarget = ref<Broadcast | null>(null);
  const cancelError = ref<string | null>(null);

  async function confirmCancel(): Promise<boolean> {
    const target = cancelTarget.value;
    if (!target) return false;
    cancelError.value = null;
    try {
      await cancelBroadcast.mutateAsync({ params: { id: target.id } });
      cancelTarget.value = null;
      toast.success(t('adminMisc.notifications.history.cancelled'));
      await invalidate('adminListBroadcasts');
      return true;
    } catch (failure) {
      cancelError.value = isApiClientError(failure) ? errorText(failure) : t('errors.unknown');
      return false;
    }
  }

  return {
    history,
    items,
    patterns,
    form,
    errors,
    formError,
    busy,
    submit,
    sendExisting,
    cancelTarget,
    cancelError,
    cancelling: cancelBroadcast.isPending,
    confirmCancel,
  };
}
