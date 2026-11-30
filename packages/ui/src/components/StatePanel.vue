<script setup lang="ts">
defineProps<{ title: string; body?: string }>();
</script>

<template>
  <div class="ag-state" role="status">
    <div v-if="$slots.icon" class="ag-state__icon" aria-hidden="true"><slot name="icon" /></div>
    <h3 class="ag-state__title">{{ title }}</h3>
    <p v-if="body" class="ag-state__body">{{ body }}</p>
    <div v-if="$slots.default" class="ag-state__actions"><slot /></div>
  </div>
</template>
