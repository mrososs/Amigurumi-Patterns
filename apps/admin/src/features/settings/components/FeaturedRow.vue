<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { ArrowDown, ArrowUp, TriangleAlert, X } from '@lucide/vue';
import { AgBadge, PhotoImage } from '@amigurumi/ui';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import { useApiQuery } from '@amigurumi/api-client';
import { altFor, variantUrl } from '../../../shared/media.ts';
import { useFormat } from '../../../shared/composables/useFormat.ts';
import LicenceBadge from '../../media/components/LicenceBadge.vue';
import type { PublishedPattern } from '../composables/useFeaturedPatterns.ts';

const props = defineProps<{
  id: string;
  index: number;
  count: number;
  /** The row's pattern when it is in the published list already loaded. */
  known: PublishedPattern | undefined;
  canEdit: boolean;
}>();
const emit = defineEmits<{ up: []; down: []; remove: [] }>();

const { t } = useI18n();
const fmt = useFormat();

// A featured id that is not in the published list is looked up on its own: it may have been unpublished.
const lookup = useApiQuery(
  'adminGetPattern',
  computed(() => ({ params: { id: props.id } })),
  { enabled: computed(() => props.known === undefined) },
);

const title = computed(() => props.known?.title ?? lookup.data.value?.title ?? null);
const cover = computed(() => props.known?.cover ?? lookup.data.value?.cover ?? null);
const status = computed(() => props.known?.status ?? lookup.data.value?.status ?? null);
const missing = computed(
  () => props.known === undefined && lookup.isError.value && !lookup.data.value,
);
const unpublished = computed(() => status.value !== null && status.value !== 'published');
const label = computed(() => title.value ?? t('adminMisc.settings.featured.unavailable'));
</script>

<template>
  <li class="row" :class="{ 'is-stale': unpublished || missing }">
    <span class="row__n" aria-hidden="true">{{ fmt.number(index + 1) }}</span>
    <span class="row__thumb">
      <PhotoImage
        :src="cover ? variantUrl(cover.variants, 96) : null"
        :alt="cover ? altFor(cover.altText, fmt.locale.value, label) : label"
        ratio="1 / 1"
      />
    </span>
    <div class="row__text">
      <div class="row__title">{{ label }}</div>
      <LicenceBadge
        v-if="cover && cover.licenseStatus !== 'confirmed'"
        :status="cover.licenseStatus"
      />
      <AgBadge v-if="unpublished || missing" tone="error">
        <TriangleAlert :size="iconSizes.inline" :stroke-width="ICON_STROKE" aria-hidden="true" />
        {{ t('adminMisc.settings.featured.notPublished') }}
      </AgBadge>
    </div>
    <span v-if="canEdit" class="row__actions">
      <button
        type="button"
        class="adm-icon-btn"
        :disabled="index === 0"
        :aria-label="t('adminMisc.settings.featured.moveUp', { title: label })"
        @click="emit('up')"
      >
        <ArrowUp :size="iconSizes.inline + 1" :stroke-width="ICON_STROKE" />
      </button>
      <button
        type="button"
        class="adm-icon-btn"
        :disabled="index === count - 1"
        :aria-label="t('adminMisc.settings.featured.moveDown', { title: label })"
        @click="emit('down')"
      >
        <ArrowDown :size="iconSizes.inline + 1" :stroke-width="ICON_STROKE" />
      </button>
      <button
        type="button"
        class="adm-icon-btn adm-icon-btn--danger"
        :aria-label="t('adminMisc.settings.featured.remove', { title: label })"
        @click="emit('remove')"
      >
        <X :size="iconSizes.inline + 1" :stroke-width="ICON_STROKE" />
      </button>
    </span>
  </li>
</template>

<style scoped>
.row {
  display: flex;
  align-items: center;
  gap: var(--ag-space-3);
  padding: 8px 0;
  border-block-start: 1px solid var(--ag-line);
}
.row.is-stale {
  background: color-mix(in srgb, var(--ag-error) 6%, transparent);
}
.row__n {
  inline-size: 20px;
  font-size: 13px;
  font-weight: 800;
  color: var(--ag-mut);
}
.row__thumb {
  display: block;
  flex: none;
  inline-size: 40px;
  block-size: 40px;
  border-radius: 10px;
  overflow: hidden;
}
.row__text {
  flex: 1;
  min-inline-size: 0;
  display: grid;
  gap: 2px;
  justify-items: start;
}
.row__title {
  font-size: 13.5px;
  font-weight: 700;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-inline-size: 100%;
}
.row__actions {
  display: inline-flex;
  gap: 2px;
}
</style>
