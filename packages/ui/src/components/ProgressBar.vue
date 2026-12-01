<script setup lang="ts">
import { computed } from 'vue';

const props = defineProps<{ value: number; label: string }>();
const percent = computed(() => Math.round(Math.min(1, Math.max(0, props.value)) * 100));
</script>

<template>
  <div
    class="ag-progress"
    role="progressbar"
    :aria-label="label"
    aria-valuemin="0"
    aria-valuemax="100"
    :aria-valuenow="percent"
  >
    <div class="ag-progress__bar" :style="{ inlineSize: `${percent}%` }" />
  </div>
</template>
