<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { BookmarkCheck, BookmarkX } from '@lucide/vue';
import type { PatternSummary } from '@amigurumi/contracts';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import { PhotoImage, ProgressBar } from '@amigurumi/ui';
import IconButton from '../../reader/components/IconButton.vue';
import { imageSource } from '../../reader/lib/media.ts';

/**
 * A pattern in the library (design 24): cover, title, reading progress and a short line of context.
 * One button: opening it continues reading where the reader stopped (the reader restores the position).
 */
const props = defineProps<{
  pattern: PatternSummary;
  /** 0-1, or `null` to hide the bar (saved patterns). */
  progress: number | null;
  percentLabel: string;
  subtitle: string;
  saved?: boolean;
  /** The pattern was unpublished, archived or removed: it is still listed (and can be removed), never hidden. */
  unavailable?: boolean;
}>();
const emit = defineEmits<{ open: []; remove: [] }>();
const { t } = useI18n();

const cover = computed(() =>
  imageSource(props.pattern.cover, props.pattern.locale, props.pattern.title, 480),
);
</script>

<template>
  <div class="ag-libcard" :class="{ 'is-unavailable': unavailable }">
    <button type="button" class="ag-libcard__main" @click="emit('open')">
      <span class="ag-libcard__thumb">
        <PhotoImage
          :src="cover?.src"
          :srcset="cover?.srcset"
          sizes="64px"
          :alt="cover?.alt ?? pattern.title"
          ratio="1 / 1"
          position="50% 40%"
        />
      </span>
      <span class="ag-libcard__body">
        <span class="ag-libcard__title" :lang="pattern.locale" dir="auto">{{ pattern.title }}</span>
        <span v-if="progress !== null" class="ag-libcard__progress">
          <ProgressBar
            :value="progress"
            :label="t('library.progressLabel', { percent: percentLabel })"
          />
          <span class="ag-libcard__pct">{{ percentLabel }}</span>
        </span>
        <span class="ag-libcard__sub" :class="{ 'is-warn': unavailable }">{{
          unavailable ? t('library.unavailable') : subtitle
        }}</span>
      </span>
      <BookmarkCheck
        v-if="saved && !unavailable"
        class="ag-libcard__saved"
        :size="iconSizes.default"
        :stroke-width="ICON_STROKE"
        :aria-label="t('library.savedAria')"
      />
    </button>
    <IconButton
      v-if="saved && unavailable"
      :label="t('library.removeSaved')"
      tone="muted"
      @click="emit('remove')"
    >
      <BookmarkX :size="iconSizes.default" :stroke-width="ICON_STROKE" aria-hidden="true" />
    </IconButton>
  </div>
</template>

<style scoped>
.ag-libcard {
  display: flex;
  align-items: center;
  gap: 4px;
  inline-size: 100%;
  min-block-size: 84px;
  padding: 10px;
  border: 1px solid var(--ag-line);
  border-radius: var(--ag-radius-lg);
  background: var(--ag-surf);
  color: var(--ag-ink);
  font-family: var(--ag-font-ui);
}
.ag-libcard.is-unavailable {
  border-style: dashed;
}
.ag-libcard.is-unavailable .ag-libcard__thumb,
.ag-libcard.is-unavailable .ag-libcard__title {
  opacity: 0.65;
}
.ag-libcard__main {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 12px;
  min-inline-size: 0;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: start;
  cursor: pointer;
}
.ag-libcard__sub.is-warn {
  color: var(--ag-apr-t);
  font-weight: 700;
}
.ag-libcard__main:focus-visible {
  outline: 3px solid var(--ag-pri);
  outline-offset: 2px;
}
.ag-libcard__thumb {
  flex: none;
  inline-size: 64px;
  border-radius: var(--ag-radius-md);
  overflow: hidden;
}
.ag-libcard__body {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 6px;
  min-inline-size: 0;
}
.ag-libcard__title {
  font-size: 14.5px;
  font-weight: 700;
  line-height: var(--ag-title-lh);
  padding-block: 0.1em;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.ag-libcard__progress {
  display: flex;
  align-items: center;
  gap: 10px;
}
.ag-libcard__progress :deep(.ag-progress) {
  flex: 1;
  border-radius: 4px;
  block-size: 4px;
}
.ag-libcard__pct {
  font-size: 12px;
  font-weight: 700;
  color: var(--ag-mut);
  font-variant-numeric: tabular-nums;
}
.ag-libcard__sub {
  font-size: 12px;
  color: var(--ag-mut);
}
.ag-libcard__saved {
  flex: none;
  color: var(--ag-pri);
}
</style>
