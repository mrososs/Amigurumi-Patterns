<script setup lang="ts">
/** Rounded white card that groups `ListRow`s (profile and settings). */
defineProps<{ label?: string }>();
</script>

<template>
  <section class="mb-list-group">
    <h2 v-if="label" class="mb-list-group__label">{{ label }}</h2>
    <div class="mb-list"><slot /></div>
  </section>
</template>

<style>
.mb-list-group__label {
  margin: 0;
  padding: 18px var(--ag-page-margin) 8px;
  font-size: 12px;
  font-weight: 800;
  letter-spacing: 0.4px;
  color: var(--ag-mut);
}
.mb-list {
  display: flex;
  flex-direction: column;
  margin-inline: var(--ag-page-margin);
  overflow: hidden;
  border: 1px solid var(--ag-line);
  border-radius: var(--ag-radius-lg);
  background: var(--ag-surf);
}
</style>
