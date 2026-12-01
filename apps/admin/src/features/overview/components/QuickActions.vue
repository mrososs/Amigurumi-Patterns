<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { BookPlus, FolderPlus, Send, Upload } from '@lucide/vue';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';

const props = defineProps<{ canEdit: boolean }>();
const { t } = useI18n();

const actions = computed(() =>
  props.canEdit
    ? [
        { key: 'createPattern', to: '/patterns/new', icon: BookPlus },
        { key: 'addCategory', to: { path: '/categories', query: { new: '1' } }, icon: FolderPlus },
        { key: 'uploadMedia', to: { path: '/media', query: { upload: '1' } }, icon: Upload },
        { key: 'sendNotification', to: '/notifications', icon: Send },
      ]
    : [],
);
</script>

<template>
  <nav v-if="actions.length" class="quick" :aria-label="t('adminMisc.overview.quick.label')">
    <RouterLink v-for="action in actions" :key="action.key" :to="action.to" class="quick__item">
      <span class="quick__icon">
        <component
          :is="action.icon"
          :size="iconSizes.nav"
          :stroke-width="ICON_STROKE"
          aria-hidden="true"
        />
      </span>
      {{ t(`adminMisc.overview.quick.${action.key}`) }}
    </RouterLink>
  </nav>
</template>

<style scoped>
.quick {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
  gap: 14px;
}
.quick__item {
  display: flex;
  align-items: center;
  gap: 12px;
  min-block-size: 60px;
  padding-inline: 16px;
  border: 1px solid var(--ag-line);
  border-radius: 14px;
  background: var(--ag-surf);
  color: var(--ag-ink);
  font-size: 14.5px;
  font-weight: 700;
  text-decoration: none;
}
.quick__item:hover {
  background: var(--ag-sunk);
}
.quick__icon {
  display: grid;
  place-items: center;
  inline-size: 38px;
  block-size: 38px;
  border-radius: var(--ag-radius-md);
  background: var(--ag-soft);
  color: var(--ag-pri-d);
}
</style>
