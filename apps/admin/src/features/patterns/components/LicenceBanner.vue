<script setup lang="ts">
import { RouterLink } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { TriangleAlert } from '@lucide/vue';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import { useFormat } from '../../../shared/composables/useFormat.ts';

defineProps<{ count: number }>();
const { t } = useI18n();
const fmt = useFormat();
</script>

<template>
  <div class="adm-banner" role="note">
    <TriangleAlert
      class="adm-banner__icon"
      :size="iconSizes.nav"
      :stroke-width="ICON_STROKE"
      aria-hidden="true"
    />
    <div>
      <span class="adm-banner__title">
        {{ t('adminPatterns.licence.banner', { count: fmt.number(count) }) }}
      </span>
      {{ t('adminPatterns.licence.bannerBody') }}
      <RouterLink to="/media" class="banner-link">{{
        t('adminPatterns.licence.review')
      }}</RouterLink>
    </div>
  </div>
</template>

<style scoped>
.banner-link {
  font-weight: 800;
  color: inherit;
  text-decoration: underline;
}
</style>
