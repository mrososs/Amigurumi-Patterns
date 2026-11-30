<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { FlaskConical } from '@lucide/vue';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';

const { t } = useI18n();
</script>

<template>
  <div class="adm-banner adm-banner--sample" role="note" data-testid="sample-notice">
    <FlaskConical
      class="adm-banner__icon"
      :size="iconSizes.nav"
      :stroke-width="ICON_STROKE"
      aria-hidden="true"
    />
    <div>
      <span class="adm-banner__title">{{ t('adminMisc.analytics.sample.title') }}</span>
      {{ t('adminMisc.analytics.sample.body') }}
    </div>
  </div>
</template>
