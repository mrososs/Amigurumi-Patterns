<script setup lang="ts">
withDefaults(defineProps<{ tone?: 'neutral' | 'primary' | 'sage' | 'apricot' | 'error' }>(), {
  tone: 'neutral',
});
</script>

<template>
  <span class="ag-badge" :class="`ag-badge--${tone}`"><slot /></span>
</template>
