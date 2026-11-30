<script setup lang="ts">
withDefaults(defineProps<{ orientation?: 'horizontal' | 'vertical' }>(), {
  orientation: 'horizontal',
});
</script>

<template>
  <hr v-if="orientation === 'horizontal'" class="ag-divider ag-divider--horizontal" />
  <span
    v-else
    class="ag-divider ag-divider--vertical"
    role="separator"
    aria-orientation="vertical"
  />
</template>
