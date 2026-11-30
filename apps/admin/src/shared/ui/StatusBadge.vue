<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { AgBadge } from '@amigurumi/ui';

export type BadgeStatus =
  | 'published'
  | 'draft'
  | 'scheduled'
  | 'archived'
  | 'active'
  | 'suspended'
  | 'deleted'
  | 'disabled'
  | 'sent'
  | 'cancelled';

const props = defineProps<{ status: BadgeStatus }>();
const { t } = useI18n();

type Tone = 'neutral' | 'primary' | 'sage' | 'apricot' | 'error';
const TONES: Record<BadgeStatus, Tone | 'info'> = {
  published: 'sage',
  active: 'sage',
  sent: 'sage',
  draft: 'neutral',
  scheduled: 'info',
  archived: 'apricot',
  suspended: 'error',
  deleted: 'error',
  disabled: 'neutral',
  cancelled: 'neutral',
};
const tone = computed(() => TONES[props.status]);
</script>

<template>
  <span v-if="tone === 'info'" class="status-info">{{ t(`adminShell.status.${status}`) }}</span>
  <AgBadge v-else :tone="tone">{{ t(`adminShell.status.${status}`) }}</AgBadge>
</template>

<style scoped>
.status-info {
  display: inline-flex;
  align-items: center;
  block-size: 22px;
  padding-inline: 9px;
  border-radius: 11px;
  font-size: 11.5px;
  font-weight: 700;
  white-space: nowrap;
  background: color-mix(in srgb, var(--ag-info) 16%, var(--ag-surf));
  color: var(--ag-info);
}
</style>
