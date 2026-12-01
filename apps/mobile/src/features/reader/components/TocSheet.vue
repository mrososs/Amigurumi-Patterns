<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { ChevronRight, Search, StickyNote, X } from '@lucide/vue';
import type { TocEntry } from '@amigurumi/article-schema';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import type { LocaleCode } from '@amigurumi/localization';
import { formatNumber, formatPercent } from '@amigurumi/localization';
import { foldWithMap, MIN_QUERY_LENGTH, normalizeQuery, type SearchHit } from '../lib/search.ts';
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
  /** Matches of the typed text in the article (the page runs the search), and how many there are in all. */
  hits: readonly SearchHit[];
  totalHits: number;
}>();
const emit = defineEmits<{
  select: [id: string];
  close: [];
  notes: [];
  /** The search text changed (the page searches the article and highlights nothing yet). */
  search: [query: string];
  /** A result row was chosen: jump there and mark every match for a moment. */
  selectHit: [index: number];
}>();
const { t } = useI18n();

const query = ref('');
watch(
  () => props.open,
  (open) => {
    if (!open) query.value = '';
  },
);
watch(query, (value) => {
  emit('search', value);
});
const typed = computed(() => Array.from(query.value.trim()).length);
const searching = computed(() => query.value.trim().length > 0);

const filtered = computed(() => {
  const needle = normalizeQuery(query.value);
  return needle
    ? props.entries.filter((e) => foldWithMap(e.text).text.includes(needle))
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
    protect-content
    @close="emit('close')"
  >
    <template #head-extra>
      <span class="ag-toc-sheet__summary">{{ summary }}</span>
    </template>
    <label class="ag-toc-sheet__search">
      <Search :size="iconSizes.inline + 3" :stroke-width="ICON_STROKE" aria-hidden="true" />
      <input
        v-model="query"
        type="search"
        :placeholder="t('reader.contents.search')"
        :aria-label="t('reader.contents.search')"
      />
      <button
        v-if="searching"
        type="button"
        class="ag-toc-sheet__clear"
        :aria-label="t('reader.contents.searchClear')"
        @click="query = ''"
      >
        <X :size="iconSizes.inline + 2" :stroke-width="ICON_STROKE" aria-hidden="true" />
      </button>
    </label>

    <section v-if="searching" class="ag-toc-sheet__results" aria-live="polite">
      <h3 class="ag-toc-sheet__heading">{{ t('reader.contents.inText') }}</h3>
      <p v-if="typed < MIN_QUERY_LENGTH" class="ag-toc-sheet__empty">
        {{ t('reader.contents.searchTooShort') }}
      </p>
      <p v-else-if="totalHits === 0" class="ag-toc-sheet__empty">
        {{ t('reader.contents.searchNone', { query: query.trim() }) }}
      </p>
      <template v-else>
        <p class="ag-toc-sheet__count-line">
          {{
            t('reader.contents.searchResults', { n: formatNumber(totalHits, locale) }, totalHits)
          }}
        </p>
        <ul class="ag-toc-sheet__hits">
          <li v-for="hit in hits" :key="hit.index">
            <button type="button" class="ag-toc-sheet__hit" @click="emit('selectHit', hit.index)">
              <span dir="auto"
                >{{ hit.before }}<mark>{{ hit.hit }}</mark
                >{{ hit.after }}</span
              >
            </button>
          </li>
        </ul>
        <p v-if="totalHits > hits.length" class="ag-toc-sheet__more">
          {{
            t('reader.contents.searchMore', { n: formatNumber(totalHits - hits.length, locale) })
          }}
        </p>
      </template>
      <h3 v-if="filtered.length > 0" class="ag-toc-sheet__heading">
        {{ t('reader.contents.sections') }}
      </h3>
    </section>

    <p v-if="entries.length === 0" class="ag-toc-sheet__empty">{{ t('reader.contents.empty') }}</p>
    <p v-else-if="filtered.length === 0 && !searching" class="ag-toc-sheet__empty">
      {{ t('reader.contents.noMatch') }}
    </p>
    <div v-else-if="filtered.length > 0" class="ag-toc-sheet__list">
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
.ag-toc-sheet__clear {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  inline-size: 36px;
  block-size: 36px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--ag-mut);
  cursor: pointer;
}
.ag-toc-sheet__heading {
  margin: var(--ag-space-3) 0 6px;
  font-size: 12.5px;
  font-weight: 800;
  color: var(--ag-ink2);
}
.ag-toc-sheet__count-line,
.ag-toc-sheet__more {
  margin: 0 0 6px;
  font-size: 12.5px;
  color: var(--ag-mut);
}
.ag-toc-sheet__hits {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.ag-toc-sheet__hit {
  inline-size: 100%;
  min-block-size: var(--ag-target);
  padding: 8px 12px;
  border: 1px solid var(--ag-line);
  border-radius: 12px;
  background: var(--ag-surf);
  color: var(--ag-ink);
  font-family: var(--ag-font-reading);
  font-size: 14px;
  line-height: 1.55;
  text-align: start;
  cursor: pointer;
}
.ag-toc-sheet__hit mark {
  padding: 0 2px;
  border-radius: 3px;
  background: var(--ag-hl-yellow);
  color: var(--ag-ink);
}
.ag-toc-sheet__hit:focus-visible,
.ag-toc-sheet__clear:focus-visible {
  outline: 3px solid var(--ag-pri);
  outline-offset: 2px;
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
