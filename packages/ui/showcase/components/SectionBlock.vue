<script setup lang="ts">
withDefaults(defineProps<{ id: string; title: string; lead?: string }>(), { lead: undefined });
</script>

<template>
  <section :id="id" class="sc-section" :aria-labelledby="`${id}-title`">
    <header class="sc-section__head">
      <h2 :id="`${id}-title`" class="sc-section__title">{{ title }}</h2>
      <p v-if="lead" class="sc-section__lead">{{ lead }}</p>
      <div v-if="$slots.actions" class="sc-section__actions"><slot name="actions" /></div>
    </header>
    <slot />
  </section>
</template>
