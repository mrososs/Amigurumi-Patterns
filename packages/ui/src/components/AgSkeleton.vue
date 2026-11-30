<script setup lang="ts">
withDefaults(defineProps<{ width?: string; height?: string; radius?: string }>(), {
  width: '100%',
  height: '16px',
  radius: 'var(--ag-radius-sm)',
});
</script>

<template>
  <span
    class="ag-skeleton"
    :style="{ inlineSize: width, blockSize: height, borderRadius: radius }"
    aria-hidden="true"
  />
</template>
