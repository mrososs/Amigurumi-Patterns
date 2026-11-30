<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { ChevronRight, Search, StickyNote } from '@lucide/vue';
import type { TocEntry } from '@amigurumi/article-schema';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import type { LocaleCode } from '@amigurumi/localization';
import { formatNumber, formatPercent } from '@amigurumi/localization';
import BottomSheet from './BottomSheet.vue';
import TocList from './TocList.vue';

/** Contents sheet (design 16): jump to a heading; the current section is highlighted. */
const props = defineProps<{
  open: boolean;
  entries: readonly TocEntry[];
  currentId: string | null;
  ratio: number;
  locale: LocaleCode;
  notesCount: number | null;
}>();
const emit = defineEmits<{ select: [id: string]; close: []; notes: [] }>();
const { t } = useI18n();

const query = ref('');
watch(
  () => props.open,
  (open) => {
    if (!open) query.value = '';
  },
);

const filtered = computed(() => {
  const needle = query.value.trim().toLocaleLowerCase();
  return needle
    ? props.entries.filter((e) => e.text.toLocaleLowerCase().includes(needle))
    : props.entries;
});
const summary = computed(() =>
  t(
    'reader.contents.summary',
    {
      n: formatNumber(props.entries.length, props.locale),
      read: formatPercent(props.ratio, props.locale),
    },
    props.entries.length,
  ),
);
</script>

<template>
  <BottomSheet
    :open="open"
    :title="t('reader.contents.title')"
    :initial="0.75"
    @close="emit('close')"
  >
    <template #head-extra>
      <span class="ag-toc-sheet__summary">{{ summary }}</span>
    </template>
    <label v-if="entries.length > 4" class="ag-toc-sheet__search">
      <Search :size="iconSizes.inline + 3" :stroke-width="ICON_STROKE" aria-hidden="true" />
      <input
        v-model="query"
        type="search"
        :placeholder="t('reader.contents.search')"
        :aria-label="t('reader.contents.search')"
      />
    </label>
    <p v-if="entries.length === 0" class="ag-toc-sheet__empty">{{ t('reader.contents.empty') }}</p>
    <p v-else-if="filtered.length === 0" class="ag-toc-sheet__empty">
      {{ t('reader.contents.noMatch') }}
    </p>
    <div v-else class="ag-toc-sheet__list">
      <TocList
        :entries="filtered"
        :all="entries"
        :current-id="currentId"
        :locale="locale"
        @select="emit('select', $event)"
      />
    </div>
    <button type="button" class="ag-toc-sheet__notes" @click="emit('notes')">
      <StickyNote :size="iconSizes.default" :stroke-width="ICON_STROKE" aria-hidden="true" />
      <span>{{ t('reader.contents.openNotes') }}</span>
      <span v-if="notesCount !== null" class="ag-toc-sheet__count">{{
        formatNumber(notesCount, locale)
      }}</span>
      <ChevronRight
        class="ag-mirror"
        :size="iconSizes.inline + 2"
        :stroke-width="ICON_STROKE"
        aria-hidden="true"
      />
    </button>
  </BottomSheet>
</template>

<style scoped>
.ag-toc-sheet__summary {
  font-size: 12.5px;
  color: var(--ag-mut);
  white-space: nowrap;
}
.ag-toc-sheet__search {
  display: flex;
  align-items: center;
  gap: 10px;
  min-block-size: 44px;
  margin-block: 6px 8px;
  padding-inline: 14px;
  border-radius: 22px;
  background: var(--ag-sunk);
  color: var(--ag-mut);
}
.ag-toc-sheet__search input {
  flex: 1;
  min-inline-size: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--ag-ink);
  font-family: var(--ag-font-ui);
  font-size: 14.5px;
}
.ag-toc-sheet__search:focus-within {
  outline: 3px solid var(--ag-pri);
  outline-offset: 1px;
}
.ag-toc-sheet__list {
  margin-inline: calc(var(--ag-space-5) * -1);
}
.ag-toc-sheet__empty {
  margin: var(--ag-space-6) 0;
  color: var(--ag-mut);
  text-align: center;
}
.ag-toc-sheet__notes {
  display: flex;
  align-items: center;
  gap: 12px;
  inline-size: 100%;
  min-block-size: var(--ag-target);
  margin-block-start: var(--ag-space-3);
  padding-inline: 14px;
  border: 1px solid var(--ag-line2);
  border-radius: 14px;
  background: var(--ag-surf);
  color: var(--ag-ink);
  font-family: var(--ag-font-ui);
  font-size: 14.5px;
  font-weight: 700;
  cursor: pointer;
}
.ag-toc-sheet__notes span:first-of-type {
  flex: 1;
  text-align: start;
}
.ag-toc-sheet__count {
  min-inline-size: 22px;
  padding-inline: 8px;
  border-radius: 11px;
  background: var(--ag-soft);
  color: var(--ag-pri-d);
  font-size: 11.5px;
  line-height: 22px;
  text-align: center;
}
.ag-toc-sheet__notes:focus-visible {
  outline: 3px solid var(--ag-pri);
  outline-offset: 2px;
}
</style>
