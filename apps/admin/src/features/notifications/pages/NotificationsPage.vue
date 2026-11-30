<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { useAdminSessionStore } from '../../../stores/session.ts';
import { variantUrl } from '../../../shared/media.ts';
import ConfirmDialog from '../../../shared/ui/ConfirmDialog.vue';
import ErrorState from '../../../shared/ui/ErrorState.vue';
import PageHeader from '../../../shared/ui/PageHeader.vue';
import { useBroadcasts } from '../composables/useBroadcasts.ts';
import ComposeCard from '../components/ComposeCard.vue';
import HistoryCard from '../components/HistoryCard.vue';
import PhonePreview from '../components/PhonePreview.vue';

const { t } = useI18n();
const session = useAdminSessionStore();
const broadcasts = useBroadcasts();

const coverSrc = computed(() => {
  const chosen = broadcasts.patterns.value.find((p) => p.id === broadcasts.form.value.patternId);
  return chosen?.cover ? variantUrl(chosen.cover.variants, 96) : null;
});
const failed = computed(
  () => broadcasts.history.isError.value && broadcasts.items.value.length === 0,
);
</script>

<template>
  <section class="adm-page">
    <PageHeader
      :title="t('adminMisc.notifications.title')"
      :subtitle="t('adminMisc.notifications.subtitle')"
    />

    <div v-if="session.canEdit" class="row">
      <ComposeCard
        v-model="broadcasts.form.value"
        class="row__main"
        :errors="broadcasts.errors.value"
        :form-error="broadcasts.formError.value"
        :busy="broadcasts.busy.value"
        :patterns="broadcasts.patterns.value"
        @submit="broadcasts.submit"
      />
      <PhonePreview
        :title="broadcasts.form.value.title"
        :body="broadcasts.form.value.body"
        :cover-src="coverSrc"
      />
    </div>
    <p v-else class="adm-banner adm-banner--info" role="note">
      {{ t('adminMisc.notifications.compose.readOnly') }}
    </p>

    <ErrorState
      v-if="failed"
      :error="broadcasts.history.error.value"
      @retry="broadcasts.history.refetch()"
    />
    <HistoryCard
      v-else
      :items="broadcasts.items.value"
      :loading="broadcasts.history.isPending.value"
      :can-edit="session.canEdit"
      :busy="broadcasts.busy.value"
      @send="broadcasts.sendExisting"
      @cancel="broadcasts.cancelTarget.value = $event"
    />

    <ConfirmDialog
      :open="broadcasts.cancelTarget.value !== null"
      :title="t('adminMisc.notifications.history.cancelTitle')"
      :confirm-label="t('adminMisc.notifications.history.cancelConfirm')"
      :cancel-label="t('adminMisc.notifications.history.keep')"
      tone="danger"
      :busy="broadcasts.cancelling.value"
      :error="broadcasts.cancelError.value"
      @confirm="broadcasts.confirmCancel"
      @cancel="broadcasts.cancelTarget.value = null"
    >
      <template v-if="broadcasts.cancelTarget.value">
        {{
          t('adminMisc.notifications.history.cancelBody', {
            title: broadcasts.cancelTarget.value.title,
          })
        }}
      </template>
    </ConfirmDialog>
  </section>
</template>

<style scoped>
.row {
  display: flex;
  align-items: flex-start;
  gap: 22px;
}
.row__main {
  flex: 1;
  min-inline-size: 0;
}
@media (max-width: 1179px) {
  .row {
    flex-direction: column;
    align-items: stretch;
  }
}
</style>
