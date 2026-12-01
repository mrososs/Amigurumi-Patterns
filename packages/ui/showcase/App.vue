<script setup lang="ts">
import { computed, watchEffect, type Component } from 'vue';
import { THEME_NAMES, type LocaleCode, type ThemeName } from '@amigurumi/design-tokens';
import { AgSegmented, type SegmentedOption } from '../src/index.ts';
import { t } from './i18n.ts';
import ArticlePage from './pages/ArticlePage.vue';
import AssetsPage from './pages/AssetsPage.vue';
import ColourPage from './pages/ColourPage.vue';
import ComponentsPage from './pages/ComponentsPage.vue';
import LayoutPage from './pages/LayoutPage.vue';
import TypographyPage from './pages/TypographyPage.vue';
import { PAGES, pageHref, route, type PageName } from './router.ts';
import { DIR_CHOICES, applyToDocument, state, type DirChoice } from './state.ts';

const PAGE_COMPONENTS: Record<PageName, Component> = {
  colour: ColourPage,
  typography: TypographyPage,
  layout: LayoutPage,
  components: ComponentsPage,
  article: ArticlePage,
  assets: AssetsPage,
};

const langOptions = computed<SegmentedOption<LocaleCode>[]>(() => [
  { value: 'en', label: t('lang_en') },
  { value: 'ar', label: t('lang_ar') },
]);
const dirOptions = computed<SegmentedOption<DirChoice>[]>(() =>
  DIR_CHOICES.map((value) => ({ value, label: t(`dir_${value}`) })),
);
const themeOptions = computed<SegmentedOption<ThemeName>[]>(() =>
  THEME_NAMES.map((value) => ({ value, label: t(`theme_${value}`) })),
);

function focusMain(): void {
  document.getElementById('sc-main')?.focus();
}

// tokens.css reads lang, dir and data-theme from <html>
watchEffect(() => {
  applyToDocument();
  document.title = `${t(`nav_${route.page}`)} · ${t('appTitle')}`;
});
</script>

<template>
  <a class="sc-skip" href="#sc-main" @click.prevent="focusMain">{{ t('skipToContent') }}</a>
  <header class="sc-header">
    <div class="sc-header__top">
      <div>
        <h1 class="sc-title">{{ t('appTitle') }}</h1>
        <p class="sc-subtitle">{{ t('appSubtitle') }}</p>
      </div>
      <div class="sc-controls" role="group" :aria-label="t('controls')">
        <div class="sc-control">
          <span class="sc-control__label">{{ t('language') }}</span>
          <AgSegmented v-model="state.locale" :options="langOptions" :label="t('language')" />
        </div>
        <div class="sc-control">
          <span class="sc-control__label">{{ t('direction') }}</span>
          <AgSegmented v-model="state.dirChoice" :options="dirOptions" :label="t('direction')" />
        </div>
        <div class="sc-control">
          <span class="sc-control__label">{{ t('theme') }}</span>
          <AgSegmented v-model="state.theme" :options="themeOptions" :label="t('theme')" />
        </div>
      </div>
    </div>
    <nav class="sc-nav" :aria-label="t('mainNav')">
      <a
        v-for="page in PAGES"
        :key="page"
        :href="pageHref(page)"
        class="sc-nav__link"
        :aria-current="route.page === page ? 'page' : undefined"
      >
        {{ t(`nav_${page}`) }}
      </a>
    </nav>
  </header>
  <main id="sc-main" class="sc-main" tabindex="-1">
    <component :is="PAGE_COMPONENTS[route.page]" />
  </main>
  <footer class="sc-footer">{{ t('honestNote') }}</footer>
</template>
