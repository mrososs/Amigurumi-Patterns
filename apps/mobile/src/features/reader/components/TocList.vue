<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { Check, MapPin } from '@lucide/vue';
import type { TocEntry } from '@amigurumi/article-schema';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import { formatNumber, type LocaleCode } from '@amigurumi/localization';

/**
 * Table of contents rows (design 16). The current section is highlighted and marked "You are here";
 * sections before it show a check mark. Level-3 headings are indented. Selecting a row emits its heading id.
 */
const props = defineProps<{
  /** Rows to show (possibly filtered by a search). */
  entries: readonly TocEntry[];
  /** The full list, so numbers and "read" marks stay right while filtering. Defaults to `entries`. */
  all?: readonly TocEntry[];
  currentId: string | null;
  locale: LocaleCode;
}>();
const emit = defineEmits<{ select: [id: string] }>();
const { t } = useI18n();

const full = computed(() => props.all ?? props.entries);
const position = computed(() => new Map(full.value.map((e, i) => [e.id, i])));
const currentIndex = computed(() => full.value.findIndex((e) => e.id === props.currentId));
</script>

<template>
  <ol class="ag-toc">
    <li v-for="entry in entries" :key="entry.id">
      <button
        type="button"
        class="ag-toc__row"
        :class="{
          'is-current': position.get(entry.id) === currentIndex,
          'is-sub': entry.level === 3,
        }"
        :aria-current="position.get(entry.id) === currentIndex ? 'location' : undefined"
        @click="emit('select', entry.id)"
      >
        <span class="ag-toc__num">{{
          formatNumber((position.get(entry.id) ?? 0) + 1, locale)
        }}</span>
        <span class="ag-toc__text">{{ entry.text }}</span>
        <span v-if="position.get(entry.id) === currentIndex" class="ag-toc__here">
          <MapPin :size="iconSizes.inline" :stroke-width="ICON_STROKE" aria-hidden="true" />
          {{ t('reader.contents.youAreHere') }}
        </span>
        <span
          v-else-if="currentIndex > -1 && (position.get(entry.id) ?? 0) < currentIndex"
          class="ag-toc__done"
        >
          <Check :size="iconSizes.inline + 2" :stroke-width="ICON_STROKE" aria-hidden="true" />
          <span class="ag-sr">{{ t('reader.contents.readSection') }}</span>
        </span>
      </button>
    </li>
  </ol>
</template>

<style scoped>
.ag-toc {
  list-style: none;
  margin: 0;
  padding: 0;
}
.ag-toc__row {
  display: flex;
  align-items: center;
  gap: 14px;
  inline-size: 100%;
  min-block-size: var(--ag-target);
  padding: 0 var(--ag-space-5);
  border: 0;
  background: transparent;
  color: var(--ag-ink);
  font-family: var(--ag-font-ui);
  font-size: 15px;
  font-weight: 600;
  text-align: start;
  cursor: pointer;
}
.ag-toc__row:focus-visible {
  outline: 3px solid var(--ag-pri);
  outline-offset: -3px;
}
.ag-toc__row.is-sub {
  padding-inline-start: calc(var(--ag-space-5) + 20px);
  font-weight: 500;
}
.ag-toc__row.is-current {
  background: var(--ag-soft);
  font-weight: 800;
}
.ag-toc__num {
  inline-size: 26px;
  flex: none;
  text-align: center;
  font-size: 12.5px;
  font-weight: 800;
  color: var(--ag-mut);
}
.is-current .ag-toc__num {
  color: var(--ag-pri-d);
}
.ag-toc__text {
  flex: 1;
  min-inline-size: 0;
}
.ag-toc__here {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11.5px;
  font-weight: 800;
  color: var(--ag-pri-d);
  white-space: nowrap;
}
.ag-toc__done {
  display: inline-flex;
  color: var(--ag-sage-t);
}
.ag-sr {
  position: absolute;
  inline-size: 1px;
  block-size: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
</style>
