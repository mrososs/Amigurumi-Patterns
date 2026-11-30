<script setup lang="ts">
withDefaults(
  defineProps<{
    title: string;
    body?: string;
    /** Colour of the icon disc: empty/default is primary, offline is info. */
    tone?: 'primary' | 'info' | 'success' | 'error';
  }>(),
  { body: undefined, tone: 'primary' },
);
</script>

<template>
  <div class="ag-state" :class="`ag-state--${tone}`" role="status">
    <div v-if="$slots.icon" class="ag-state__icon" aria-hidden="true"><slot name="icon" /></div>
    <h3 class="ag-state__title">{{ title }}</h3>
    <p v-if="body" class="ag-state__body">{{ body }}</p>
    <div v-if="$slots.default" class="ag-state__actions"><slot /></div>
  </div>
</template>
