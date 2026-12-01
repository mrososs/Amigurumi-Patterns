<script setup lang="ts">
import { computed, ref, watch } from 'vue';

/**
 * Round avatar: the reader's photo when there is one, otherwise their initials. The image is decorative
 * (the name is always shown next to it).
 */
const props = withDefaults(defineProps<{ url: string | null; name: string; size?: number }>(), {
  size: 68,
});

const failed = ref(false);
watch(
  () => props.url,
  () => {
    failed.value = false;
  },
);

/** First letter of the first two words, e.g. "Mariam Hassan" → "MH". Works for Arabic names too. */
const initials = computed(() =>
  props.name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => Array.from(word)[0] ?? '')
    .join('')
    .toLocaleUpperCase(),
);
const style = computed(() => ({
  inlineSize: `${props.size}px`,
  blockSize: `${props.size}px`,
  fontSize: `${Math.round(props.size * 0.36)}px`,
}));
</script>

<template>
  <span class="mb-avatar" :style="style" data-testid="user-avatar">
    <img
      v-if="url && !failed"
      class="mb-avatar__img"
      :src="url"
      alt=""
      data-testid="user-avatar-image"
      @error="failed = true"
    />
    <span v-else class="mb-avatar__initials" aria-hidden="true" data-testid="user-avatar-initials">
      {{ initials }}
    </span>
  </span>
</template>

<style>
.mb-avatar {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  overflow: hidden;
  border-radius: 50%;
  background: var(--ag-soft);
  color: var(--ag-pri-d);
  font-family: var(--ag-font-display);
  font-weight: 600;
}
.mb-avatar__img {
  inline-size: 100%;
  block-size: 100%;
  object-fit: cover;
}
</style>
