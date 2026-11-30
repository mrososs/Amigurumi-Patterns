<script setup lang="ts">
/** Section title (18px display) with an optional "see all" link on the opposite side. */
withDefaults(defineProps<{ title: string; actionLabel?: string; to?: string }>(), {
  actionLabel: '',
  to: '',
});
</script>

<template>
  <div class="mb-section-head">
    <h2 class="mb-section-head__title">{{ title }}</h2>
    <router-link v-if="to && actionLabel" :to="to" class="mb-section-head__action">
      {{ actionLabel }}
    </router-link>
  </div>
</template>

<style>
.mb-section-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--ag-space-3);
  padding-inline: var(--ag-page-margin);
}
.mb-section-head__title {
  margin: 0;
  font-family: var(--ag-font-display);
  font-size: 18px;
  font-weight: 600;
  line-height: var(--ag-h2-lh);
  color: var(--ag-ink);
}
.mb-section-head__action {
  display: inline-flex;
  align-items: center;
  min-block-size: 32px;
  font-size: 13px;
  font-weight: 700;
  color: var(--ag-pri-d);
  text-decoration: none;
}
</style>
