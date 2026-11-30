<script setup lang="ts">
import { computed } from 'vue';
import { ArticleImage, ArticleRenderer } from '@amigurumi/article-renderer';
import { isSafeUrl, type ArticleDocument } from '@amigurumi/article-schema';
import type { MediaRef } from '@amigurumi/contracts';
import type { ReaderView } from '../model/readerView.ts';
import { previewCssVars, type PreviewSettings } from '../model/previewTheme.ts';
import { previewText } from '../model/previewText.ts';

const props = withDefaults(
  defineProps<{
    /** The last valid document. `null` shows the empty state. Never a partially valid one. */
    article: ArticleDocument | null;
    view: ReaderView;
    media: Record<string, MediaRef>;
    settings: PreviewSettings;
    idPrefix?: string;
  }>(),
  { idPrefix: 'preview-' },
);

const vars = computed(() => previewCssVars(props.settings));
const dir = computed(() => (props.settings.locale === 'ar' ? 'rtl' : 'ltr'));
const txt = (key: string, params?: Record<string, string | number>) =>
  previewText(props.settings.locale, key, params);

const labels = computed(() => ({
  important: txt('callout.important'),
  tip: txt('callout.tip'),
  warning: txt('callout.warning'),
}));

const meta = computed(() =>
  [
    props.view.categoryName,
    txt('minutesRead', { n: props.view.readingMinutes }),
    txt(`difficulty.${props.view.difficulty}`),
  ]
    .filter((part) => part !== '')
    .join(' · '),
);

function href(url: string | null): string | null {
  return url && isSafeUrl(url) ? url : null;
}

const sourcesTitle = computed(() => txt('sources'));
const showSources = computed(() => props.view.credits.length > 0 || href(props.view.designer.url));
</script>

<template>
  <div class="ed-reader" :style="vars" :dir="dir" :lang="settings.locale">
    <header class="ed-reader__head">
      <ArticleImage
        v-if="view.cover"
        :media="view.cover"
        :alt="view.title"
        class="ed-reader__cover"
      />
      <div class="ed-reader__titles">
        <p v-if="meta" class="ed-reader__meta">{{ meta }}</p>
        <h1 class="ed-reader__title" dir="auto">
          {{ view.title || txt('untitled') }}
        </h1>
        <p v-if="view.designer.name" class="ed-reader__by" dir="auto">
          <span>{{ txt('by') }}</span>
          <a
            v-if="href(view.designer.url)"
            :href="href(view.designer.url) ?? undefined"
            target="_blank"
            rel="noopener noreferrer nofollow"
          >
            {{ view.designer.name }}
          </a>
          <span v-else>{{ view.designer.name }}</span>
        </p>
        <p v-if="view.summary" class="ed-reader__summary" dir="auto">{{ view.summary }}</p>
      </div>
    </header>

    <ArticleRenderer
      v-if="article"
      :article="article"
      :locale="settings.locale"
      :media="media"
      :id-prefix="idPrefix"
      :labels="labels"
    />
    <p v-else class="ed-reader__empty">{{ txt('empty') }}</p>

    <footer v-if="showSources" class="ed-reader__sources">
      <h2 class="ed-reader__sources-title">{{ sourcesTitle }}</h2>
      <ul>
        <li v-if="href(view.designer.url)">
          <a
            :href="href(view.designer.url) ?? undefined"
            target="_blank"
            rel="noopener noreferrer nofollow"
          >
            {{ view.designer.name }}
          </a>
        </li>
        <li v-for="(credit, index) in view.credits" :key="index" dir="auto">
          <a
            v-if="href(credit.url)"
            :href="href(credit.url) ?? undefined"
            target="_blank"
            rel="noopener noreferrer nofollow"
          >
            {{ credit.label }}
          </a>
          <span v-else>{{ credit.label }}</span>
        </li>
      </ul>
    </footer>
  </div>
</template>
