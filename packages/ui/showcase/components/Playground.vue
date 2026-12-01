<script setup lang="ts">
import { t } from '../i18n.ts';
import CopyButton from './CopyButton.vue';

/** Props controls on the start side, live preview and the usage snippet on the other. */
defineProps<{ title: string; snippet: string }>();
</script>

<template>
  <div class="sc-card sc-playground">
    <h3 class="sc-card__title">
      {{ title }} <span class="sc-card__meta">{{ t('playground') }}</span>
    </h3>
    <div class="sc-playground__body">
      <div class="sc-playground__controls" role="group" :aria-label="t('props')">
        <slot name="controls" />
      </div>
      <div class="sc-playground__preview"><slot /></div>
    </div>
    <div class="sc-snippet">
      <code dir="ltr">{{ snippet }}</code>
      <CopyButton compact :value="snippet" :label="t('usage')" />
    </div>
  </div>
</template>
