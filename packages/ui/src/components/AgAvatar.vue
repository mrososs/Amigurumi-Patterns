<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import PhotoImage from './PhotoImage.vue';

const props = withDefaults(
  defineProps<{
    /** Person's name: used for the initials and as the accessible name. */
    name: string;
    src?: string | null;
    size?: 'sm' | 'md' | 'lg' | 'xl';
    tone?: 'primary' | 'sage' | 'apricot';
  }>(),
  { src: undefined, size: 'md', tone: 'primary' },
);

const failed = ref(false);
watch(
  () => props.src,
  () => {
    failed.value = false;
  },
);

const initials = computed(() =>
  props.name
    .trim()
    .split(/\s+/u)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => Array.from(word)[0] ?? '')
    .join(''),
);
</script>

<template>
  <span
    class="ag-avatar"
    :class="[`ag-avatar--${size}`, tone === 'primary' ? null : `ag-avatar--${tone}`]"
  >
    <PhotoImage v-if="src && !failed" :src="src" :alt="name" ratio="1 / 1" @fail="failed = true" />
    <span v-else role="img" :aria-label="name">{{ initials }}</span>
  </span>
</template>
