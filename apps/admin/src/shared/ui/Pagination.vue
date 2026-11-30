<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { ChevronLeft, ChevronRight } from '@lucide/vue';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import { useFormat } from '../composables/useFormat.ts';
import { pageWindow } from './table.ts';

const props = defineProps<{
  page: number;
  pageSize: number;
  total: number;
  /** Noun after the count, already translated, e.g. "patterns". */
  noun?: string;
}>();
const emit = defineEmits<{ 'update:page': [page: number] }>();

const { t } = useI18n();
const fmt = useFormat();

const lastPage = computed(() => Math.max(1, Math.ceil(props.total / props.pageSize)));
const pages = computed(() => pageWindow(props.page, lastPage.value));
const from = computed(() => (props.total === 0 ? 0 : (props.page - 1) * props.pageSize + 1));
const to = computed(() => Math.min(props.total, props.page * props.pageSize));

function go(next: number) {
  if (next >= 1 && next <= lastPage.value && next !== props.page) emit('update:page', next);
}
</script>

<template>
  <nav class="pager" :aria-label="t('adminShell.pagination.label')">
    <p class="pager__summary" role="status">
      <template v-if="total === 0">{{ t('adminShell.pagination.none') }}</template>
      <template v-else>
        {{
          t('adminShell.pagination.showing', {
            from: fmt.number(from),
            to: fmt.number(to),
            total: fmt.number(total),
          })
        }}
        <span v-if="noun">{{ noun }}</span>
      </template>
    </p>
    <ul v-if="lastPage > 1" class="pager__pages">
      <li>
        <button
          type="button"
          class="pager__btn"
          :disabled="page <= 1"
          :aria-label="t('adminShell.pagination.previous')"
          @click="go(page - 1)"
        >
          <ChevronLeft class="pager__chev" :size="iconSizes.inline" :stroke-width="ICON_STROKE" />
        </button>
      </li>
      <li v-for="(p, index) in pages" :key="`${p ?? 'gap'}-${index}`">
        <span v-if="p === null" class="pager__gap" aria-hidden="true">…</span>
        <button
          v-else
          type="button"
          class="pager__btn"
          :class="{ 'is-current': p === page }"
          :aria-current="p === page ? 'page' : undefined"
          :aria-label="t('adminShell.pagination.page', { n: fmt.number(p) })"
          @click="go(p)"
        >
          {{ fmt.number(p) }}
        </button>
      </li>
      <li>
        <button
          type="button"
          class="pager__btn"
          :disabled="page >= lastPage"
          :aria-label="t('adminShell.pagination.next')"
          @click="go(page + 1)"
        >
          <ChevronRight class="pager__chev" :size="iconSizes.inline" :stroke-width="ICON_STROKE" />
        </button>
      </li>
    </ul>
  </nav>
</template>

<style scoped>
.pager {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--ag-space-3);
  padding: 14px 4px 0;
  font-size: 13px;
  color: var(--ag-mut);
}
.pager__summary {
  margin: 0;
}
.pager__pages {
  display: flex;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.pager__btn {
  min-inline-size: 36px;
  block-size: 36px;
  padding-inline: 10px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--ag-line2);
  border-radius: 10px;
  background: var(--ag-surf);
  color: var(--ag-ink2);
  font: inherit;
  font-weight: 700;
  cursor: pointer;
}
.pager__btn:hover:not(:disabled):not(.is-current) {
  background: var(--ag-sunk);
}
.pager__btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}
.pager__btn.is-current {
  background: var(--ag-ink);
  border-color: var(--ag-ink);
  color: var(--ag-bg);
}
.pager__gap {
  display: inline-flex;
  align-items: center;
  block-size: 36px;
  padding-inline: 4px;
}
[dir='rtl'] .pager__chev {
  transform: scaleX(-1);
}
</style>
