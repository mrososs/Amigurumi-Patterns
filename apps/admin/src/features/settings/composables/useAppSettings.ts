import { computed, reactive, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useApiMutation, useApiQuery, useInvalidate } from '@amigurumi/api-client';
import { useErrorText } from '../../../shared/composables/useErrorText.ts';
import { useToast } from '../../../shared/composables/useToast.ts';
import { useAdminSessionStore } from '../../../stores/session.ts';
import { isValidMinVersion } from '../model.ts';

/** Application settings: everyone reads them, only owners write. Nothing is shown as saved unless the API said so. */
export function useAppSettings() {
  const { t } = useI18n();
  const errorText = useErrorText();
  const toast = useToast();
  const invalidate = useInvalidate();
  const session = useAdminSessionStore();

  const query = useApiQuery('adminGetSettings');
  const update = useApiMutation('adminUpdateSettings');

  const form = reactive({ minSupportedAppVersion: '', voiceReaderEnabled: true });
  const versionInvalid = ref(false);
  const formError = ref<string | null>(null);

  // Mirror the server's values whenever they (re)load, so the form always starts from what is really stored.
  watch(
    () => query.data.value,
    (settings) => {
      if (!settings) return;
      form.minSupportedAppVersion = settings.minSupportedAppVersion;
      form.voiceReaderEnabled = settings.voiceReaderEnabled;
    },
    { immediate: true },
  );

  const canEdit = computed(() => session.isOwner);
  const dirty = computed(() => {
    const stored = query.data.value;
    return (
      stored !== undefined &&
      (form.minSupportedAppVersion.trim() !== stored.minSupportedAppVersion ||
        form.voiceReaderEnabled !== stored.voiceReaderEnabled)
    );
  });

  async function save(): Promise<boolean> {
    formError.value = null;
    versionInvalid.value = !isValidMinVersion(form.minSupportedAppVersion);
    if (versionInvalid.value || !canEdit.value) return false;
    try {
      await update.mutateAsync({
        body: {
          minSupportedAppVersion: form.minSupportedAppVersion.trim(),
          voiceReaderEnabled: form.voiceReaderEnabled,
        },
      });
      toast.success(t('adminMisc.settings.app.saved'));
      await invalidate('adminGetSettings');
      return true;
    } catch (failure) {
      formError.value = errorText(failure);
      return false;
    }
  }

  return {
    query,
    form,
    versionInvalid,
    formError,
    canEdit,
    dirty,
    saving: update.isPending,
    save,
  };
}
