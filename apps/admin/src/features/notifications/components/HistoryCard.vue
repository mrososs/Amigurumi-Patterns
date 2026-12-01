<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { BellOff } from '@lucide/vue';
import { AgBadge, AgButton, StatePanel } from '@amigurumi/ui';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import { useFormat } from '../../../shared/composables/useFormat.ts';
import DataTable from '../../../shared/ui/DataTable.vue';
import StatusBadge from '../../../shared/ui/StatusBadge.vue';
import { col } from '../../../shared/ui/table.ts';
import { HISTORY_TABS, matchesTab, type HistoryTab } from '../model.ts';
import type { Broadcast } from '../composables/useBroadcasts.ts';

const props = defineProps<{
  items: readonly Broadcast[];
  loading: boolean;
  canEdit: boolean;
  busy: boolean;
}>();
const emit = defineEmits<{ send: [broadcast: Broadcast]; cancel: [broadcast: Broadcast] }>();

const { t } = useI18n();
const fmt = useFormat();
const tab = ref<HistoryTab>('all');

const rows = computed(() => props.items.filter((b) => matchesTab(b.status, tab.value)));

const columns = computed(() => [
  col<Broadcast>('title', t('adminMisc.notifications.compose.notifTitle'), { rowHeader: true }),
  col<Broadcast>('audience', t('adminMisc.notifications.compose.audience')),
  col<Broadcast>('status', t('adminShell.filter.status')),
  col<Broadcast>('when', ''),
  col<Broadcast>('actions', t('adminShell.table.actions'), { end: true, hideHeader: true }),
]);

const audienceLabel = (b: Broadcast) =>
  t(
    `adminMisc.notifications.compose.${b.audience === 'all' ? 'audienceAll' : b.audience === 'ar' ? 'audienceAr' : 'audienceEn'}`,
  );

function whenText(b: Broadcast): string {
  if (b.status === 'sent' && b.sentAt)
    return t('adminMisc.notifications.history.sentOn', { when: fmt.dateTime(b.sentAt) });
  if (b.status === 'scheduled' && b.scheduledFor)
    return t('adminMisc.notifications.history.scheduledFor', {
      when: fmt.dateTime(b.scheduledFor),
    });
  return t('adminMisc.notifications.history.createdOn', { when: fmt.dateTime(b.createdAt) });
}
const tabLabel = (key: HistoryTab) => t(`adminMisc.notifications.history.tabs.${key}`);
</script>

<template>
  <section class="adm-card" aria-labelledby="history-title">
    <div class="adm-card__head">
      <h2 id="history-title" class="adm-card__title">
        {{ t('adminMisc.notifications.history.title') }}
      </h2>
      <div class="tabs" role="group" :aria-label="t('adminMisc.notifications.history.tabs.label')">
        <button
          v-for="key in HISTORY_TABS"
          :key="key"
          type="button"
          class="pill"
          :class="{ 'is-active': tab === key }"
          :aria-pressed="tab === key"
          @click="tab = key"
        >
          {{ tabLabel(key) }}
        </button>
      </div>
    </div>

    <DataTable
      :columns="columns"
      :data="rows"
      :loading="loading"
      :caption="t('adminMisc.notifications.history.title')"
      :get-row-id="(row: Broadcast) => row.id"
    >
      <template #cell-title="{ row }">
        <div class="adm-cell-title">
          <div class="adm-cell-title__name">{{ row.title }}</div>
          <div class="adm-hint">{{ row.body }}</div>
        </div>
      </template>
      <template #cell-audience="{ row }"
        ><AgBadge>{{ audienceLabel(row) }}</AgBadge></template
      >
      <template #cell-status="{ row }"><StatusBadge :status="row.status" /></template>
      <template #cell-when="{ row }"
        ><span class="adm-muted">{{ whenText(row) }}</span></template
      >
      <template #cell-actions="{ row }">
        <span v-if="canEdit" class="acts">
          <AgButton
            v-if="row.status === 'draft' || row.status === 'scheduled'"
            variant="ghost"
            size="sm"
            :disabled="busy"
            @click="emit('send', row)"
          >
            {{ t('adminMisc.notifications.history.send') }}
          </AgButton>
          <AgButton
            v-if="row.status === 'scheduled'"
            variant="ghost"
            size="sm"
            :disabled="busy"
            @click="emit('cancel', row)"
          >
            {{ t('adminMisc.notifications.history.cancel') }}
          </AgButton>
        </span>
      </template>
      <template #empty>
        <StatePanel
          :title="t('adminMisc.notifications.history.empty.title')"
          :body="t('adminMisc.notifications.history.empty.body')"
        >
          <template #icon><BellOff :size="iconSizes.large" :stroke-width="ICON_STROKE" /></template>
        </StatePanel>
      </template>
    </DataTable>
  </section>
</template>

<style scoped>
.tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.pill {
  block-size: 32px;
  padding-inline: 12px;
  border: 1px solid var(--ag-line);
  border-radius: 16px;
  background: var(--ag-surf);
  color: var(--ag-ink2);
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}
.pill.is-active {
  background: var(--ag-ink);
  border-color: var(--ag-ink);
  color: var(--ag-bg);
}
.acts {
  display: inline-flex;
  gap: 2px;
}
</style>
