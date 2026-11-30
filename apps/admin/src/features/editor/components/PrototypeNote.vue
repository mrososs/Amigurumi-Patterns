<script setup lang="ts">
import { useI18n } from 'vue-i18n';

defineProps<{ text: string }>();
const { t } = useI18n();
</script>

<template>
  <p class="ed-proto">
    <span class="ed-proto__chip">{{ t('state.prototype') }}</span>
    <span>{{ text }}</span>
  </p>
</template>
