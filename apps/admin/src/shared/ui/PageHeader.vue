<script setup lang="ts">
defineProps<{ title: string; subtitle?: string | undefined }>();
</script>

<template>
  <header class="adm-head">
    <div>
      <h1 class="adm-title">{{ title }}</h1>
      <p v-if="subtitle" class="adm-subtitle">{{ subtitle }}</p>
    </div>
    <div v-if="$slots.default" class="adm-head__actions"><slot /></div>
  </header>
</template>
