<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { env } from '../../../app/env.ts';

defineProps<{ text: string }>();
const { t } = useI18n();
/** These notes describe what the in-browser mock simulates. Against a real API they would be false. */
const isMock = env.apiMode === 'mock';
</script>

<template>
  <p v-if="isMock" class="ed-proto">
    <span class="ed-proto__chip">{{ t('state.prototype') }}</span>
    <span>{{ text }}</span>
  </p>
</template>
