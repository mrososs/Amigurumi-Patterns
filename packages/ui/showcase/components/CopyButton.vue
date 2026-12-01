<script setup lang="ts">
import { Check, Copy } from '@lucide/vue';
import { onBeforeUnmount, ref } from 'vue';
import { copyText } from '../clipboard.ts';
import { t } from '../i18n.ts';

const props = withDefaults(defineProps<{ value: string; label?: string; compact?: boolean }>(), {
  label: undefined,
  compact: false,
});

const done = ref(false);
let timer: ReturnType<typeof setTimeout> | undefined;

async function copy(): Promise<void> {
  done.value = await copyText(props.value);
  clearTimeout(timer);
  timer = setTimeout(() => {
    done.value = false;
  }, 1400);
}

onBeforeUnmount(() => {
  clearTimeout(timer);
});
</script>

<template>
  <button
    type="button"
    class="sc-copy"
    :class="{ 'is-done': done, 'sc-copy--compact': compact }"
    :aria-label="`${t('copy')}: ${label ?? value}`"
    :title="`${t('copy')}: ${value}`"
    @click="copy"
  >
    <component
      :is="done ? Check : Copy"
      :size="compact ? 14 : 16"
      :stroke-width="1.75"
      aria-hidden="true"
    />
    <span v-if="!compact" class="sc-copy__text">{{ done ? t('copied') : (label ?? value) }}</span>
    <span class="ag-visually-hidden" aria-live="polite">{{ done ? t('copied') : '' }}</span>
  </button>
</template>
