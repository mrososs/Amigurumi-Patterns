<script setup lang="ts">
import { computed, ref } from 'vue';
import { ArticleRenderer, parseForRender } from '@amigurumi/article-renderer';
import {
  estimateReadingMinutes,
  extractToc,
  listTextBlocks,
  blockText,
} from '@amigurumi/article-schema';
import { formatNumber } from '@amigurumi/localization';
import { AgBadge, AgSwitch } from '../../src/index.ts';
import ReadingControls from '../components/ReadingControls.vue';
import SectionBlock from '../components/SectionBlock.vue';
import {
  ANNOTATION_SPECS,
  sampleAnnotations,
  sampleArticle,
  sampleMedia,
} from '../data/sampleArticle.ts';
import { t } from '../i18n.ts';
import { readingVars, state } from '../state.ts';

const ID_PREFIX = 'sc-';

const doc = computed(() => sampleArticle(state.locale));
const parsed = computed(() => parseForRender(doc.value));
const showAnnotations = ref(true);
const missingPhotos = ref(false);
const phoneWidth = ref(false);
const selectedId = ref<string | null>(null);

const annotations = computed(() =>
  showAnnotations.value ? sampleAnnotations(doc.value, state.locale) : [],
);
const media = computed(() => sampleMedia(missingPhotos.value));
const toc = computed(() => extractToc(doc.value));
const minutes = computed(() => estimateReadingMinutes(doc.value));
const labels = computed(() => ({
  important: t('calloutImportant'),
  tip: t('calloutTip'),
  warning: t('calloutWarning'),
}));

const selected = computed(() => {
  const spec = ANNOTATION_SPECS.find((s) => s.id === selectedId.value);
  const resolved = annotations.value.find((a) => a.id === selectedId.value);
  if (!spec || !resolved) return null;
  const block = listTextBlocks(doc.value).find((b) => b.id === resolved.blockId);
  return {
    kind: spec.kind,
    color: spec.color,
    text: block ? blockText(block.node).slice(resolved.start, resolved.end) : '',
  };
});

const COLORS = ['yellow', 'pink', 'green', 'blue', 'lilac'] as const;

function jump(id: string): void {
  document.getElementById(ID_PREFIX + id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
</script>

<template>
  <div class="sc-page">
    <SectionBlock id="article-sample" :title="t('articleTitle')" :lead="t('articleLead')">
      <div class="sc-card sc-article-controls">
        <ReadingControls />
        <div class="sc-row">
          <AgSwitch v-model="showAnnotations" :label="t('showAnnotations')" />
          <AgSwitch v-model="missingPhotos" :label="t('simulateMissing')" />
          <AgSwitch v-model="phoneWidth" :label="t('phoneWidth')" />
        </div>
        <div class="sc-row">
          <AgBadge v-if="parsed.ok" tone="sage">{{ t('schemaValid') }}</AgBadge>
          <AgBadge v-else tone="error">{{ t('schemaInvalid') }}</AgBadge>
          <AgBadge>{{ t('minutesRead') }}: {{ formatNumber(minutes, state.locale) }}</AgBadge>
          <AgBadge tone="info"
            >{{ t('revision') }} {{ formatNumber(doc.revision, state.locale) }}</AgBadge
          >
        </div>
      </div>

      <div class="sc-article-layout">
        <aside class="sc-card sc-toc" :aria-label="t('contents')">
          <h3 class="sc-card__title">{{ t('contents') }}</h3>
          <ol class="sc-toc__list">
            <li v-for="entry in toc" :key="entry.id" :class="{ 'is-sub': entry.level === 3 }">
              <button type="button" class="sc-link-btn" @click="jump(entry.id)">
                {{ entry.text }}
              </button>
            </li>
          </ol>
          <h3 class="sc-card__title">{{ t('annotationLegend') }}</h3>
          <ul class="sc-legend">
            <li v-for="color in COLORS" :key="color">
              <span class="sc-hl" :style="{ background: `var(--ag-hl-${color})` }">{{
                color
              }}</span>
            </li>
            <li>
              <span class="ag-annotation ag-annotation--note" data-color="yellow">{{
                t('noteMarker')
              }}</span>
            </li>
          </ul>
          <p v-if="selected" class="sc-note" role="status">
            {{ t('annotationSelected') }}: <strong>{{ selected.kind }}</strong> /
            {{ selected.color }} / "{{ selected.text }}"
          </p>
          <p v-else class="sc-note">{{ t('annotationHint') }}</p>
        </aside>

        <div
          class="sc-article-frame"
          :class="{ 'sc-article-frame--phone': phoneWidth }"
          :style="readingVars"
        >
          <ArticleRenderer
            v-if="parsed.ok"
            :article="parsed.article"
            :locale="state.locale"
            :media="media"
            :annotations="annotations"
            :labels="labels"
            :id-prefix="ID_PREFIX"
            @annotation-click="selectedId = $event"
          />
          <ul v-else class="sc-note">
            <li v-for="issue in parsed.issues" :key="issue.path">
              {{ issue.path }}: {{ issue.message }}
            </li>
          </ul>
        </div>
      </div>
    </SectionBlock>
  </div>
</template>
