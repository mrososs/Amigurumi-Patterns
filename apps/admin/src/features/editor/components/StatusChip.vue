<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { AgBadge } from '@amigurumi/ui';
import type { PatternStatus } from '@amigurumi/contracts';

const props = defineProps<{ status: PatternStatus; isNew?: boolean }>();
const { t } = useI18n();

const tone = computed(() => {
  switch (props.status) {
    case 'published':
      return 'sage';
    case 'scheduled':
      return 'apricot';
    case 'archived':
      return 'neutral';
    default:
      return 'neutral';
  }
});
</script>

<template>
  <AgBadge :tone="tone">
    {{ isNew ? t('adminEditor.status.new') : t(`adminEditor.status.${status}`) }}
  </AgBadge>
</template>
