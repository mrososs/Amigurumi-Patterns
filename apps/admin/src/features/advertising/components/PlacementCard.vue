<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { Pencil } from '@lucide/vue';
import type { AdPlacement, AdSlot } from '@amigurumi/contracts';
import { AgBadge, AgButton } from '@amigurumi/ui';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import { slotKey } from '../model.ts';

defineProps<{
  adSlot: AdSlot;
  placement: AdPlacement | null;
  canEdit: boolean;
  selected: boolean;
}>();
const emit = defineEmits<{ edit: [] }>();
const { t } = useI18n();
</script>

<template>
  <li class="card" :class="{ 'is-selected': selected }">
    <div class="card__main">
      <h3 class="card__title">{{ t(`adminMisc.advertising.slot.${slotKey(adSlot)}`) }}</h3>
      <p v-if="placement" class="adm-muted card__sub">
        {{
          t('adminMisc.advertising.summary', {
            format: t(`adminMisc.advertising.format.${placement.format}`),
            height: placement.reservedHeight,
          })
        }}
      </p>
      <p v-else class="adm-muted card__sub">{{ t('adminMisc.advertising.notConfigured') }}</p>
      <div v-if="placement" class="card__meta">
        <AgBadge :tone="placement.enabled ? 'sage' : 'neutral'">
          {{
            placement.enabled
              ? t('adminMisc.advertising.activeState')
              : t('adminMisc.advertising.disabledState')
          }}
        </AgBadge>
        <AgBadge v-if="placement.testMode" tone="apricot">{{
          t('adminMisc.advertising.testMode')
        }}</AgBadge>
        <AgBadge v-if="placement.everyNth"
          >{{ t('adminMisc.advertising.everyNth') }}: {{ placement.everyNth }}</AgBadge
        >
      </div>
    </div>
    <div
      v-if="placement"
      class="reserved"
      :style="{ blockSize: `${Math.round(placement.reservedHeight / 2)}px` }"
      aria-hidden="true"
    >
      <span class="reserved__tag">{{ t('adminMisc.advertising.adLabel') }}</span>
      <span class="adm-muted">{{ t('adminMisc.advertising.reservedLabel') }}</span>
    </div>
    <AgButton v-if="canEdit" variant="secondary" size="sm" @click="emit('edit')">
      <Pencil :size="iconSizes.inline" :stroke-width="ICON_STROKE" aria-hidden="true" />
      {{ placement ? t('adminMisc.advertising.edit') : t('adminMisc.advertising.create') }}
    </AgButton>
  </li>
</template>

<style scoped>
.card {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--ag-space-4);
  padding: var(--ag-space-4) 0;
  border-block-start: 1px solid var(--ag-line);
}
.card.is-selected {
  background: var(--ag-soft);
  margin-inline: calc(var(--ag-space-4) * -1);
  padding-inline: var(--ag-space-4);
}
.card__main {
  flex: 1;
  min-inline-size: 220px;
}
.card__title {
  margin: 0;
  font-size: 14.5px;
  font-weight: 800;
}
.card__sub {
  margin: 2px 0 8px;
  font-size: 12.5px;
}
.card__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.reserved {
  display: flex;
  align-items: center;
  gap: var(--ag-space-2);
  inline-size: 220px;
  min-block-size: 25px;
  padding-inline: 12px;
  border: 1px dashed var(--ag-line2);
  border-radius: var(--ag-radius-md);
  background: var(--ag-sunk);
  font-size: 11.5px;
}
.reserved__tag {
  padding: 1px 6px;
  border-radius: 4px;
  background: var(--ag-ink2);
  color: var(--ag-bg);
  font-size: 10.5px;
  font-weight: 800;
}
</style>
