<script setup lang="ts">
import { computed } from 'vue';
import {
  fontFamilies,
  readingCssVars,
  typeScale,
  type LocaleCode,
  type TypeStepName,
} from '@amigurumi/design-tokens';
import { formatDate, formatNumber, formatPercent } from '@amigurumi/localization';
import CopyButton from '../components/CopyButton.vue';
import ReadingControls from '../components/ReadingControls.vue';
import SectionBlock from '../components/SectionBlock.vue';
import ThemeScope from '../components/ThemeScope.vue';
import TokenSearch from '../components/TokenSearch.vue';
import { t, type StringKey } from '../i18n.ts';
import { matchesQuery } from '../search.ts';
import { state } from '../state.ts';

const LOCALES: LocaleCode[] = ['en', 'ar'];
const STEP_NAMES: TypeStepName[] = ['display', 'h1', 'h2', 'title', 'body', 'caption'];

const STEP_LABELS: Record<TypeStepName, StringKey> = {
  display: 'stepDisplay',
  h1: 'stepH1',
  h2: 'stepH2',
  title: 'stepTitle',
  body: 'stepBody',
  caption: 'stepCaption',
};

const SAMPLES: Record<LocaleCode, Record<TypeStepName, string>> = {
  en: {
    display: 'Badr & Anis',
    h1: 'Anis: the head',
    h2: 'Materials and tools',
    title: 'Continue reading',
    body: 'Saved to My Library',
    caption: 'Photo: Hadeel Alnatour',
  },
  ar: {
    display: 'بدر وأنيس',
    h1: 'أنيس: الرأس',
    h2: 'الأدوات والمواد',
    title: 'تابعي القراءة',
    body: 'تم الحفظ في مكتبتي',
    caption: 'تصوير: هديل الناطور',
  },
};

const READING_SAMPLE: Record<LocaleCode, string[]> = {
  en: [
    'Two little crochet friends, Badr and Anis, with a photo for nearly every step. Suitable for beginners and experienced makers.',
    'R2: inc in every stitch (12). Place the safety eyes between rounds 11 and 12, leaving 4 stitches between them.',
  ],
  ar: [
    'صديقان صغيران من الكروشيه، بدر وأنيس، مع صورة لكل خطوة تقريبًا. مناسب للمبتدئات وللمحترفات على حد سواء.',
    'الجولة 2: زيادة في كل غرزة (12). ضعي عيني الأمان بين الجولتين 11 و12 مع ترك 4 غرز بينهما.',
  ],
};

const FAMILY_NAMES: Record<LocaleCode, { role: StringKey; name: string; css: string }[]> = {
  en: [
    { role: 'familyDisplay', name: 'Fraunces', css: fontFamilies.en.display },
    { role: 'familyUi', name: 'Manrope', css: fontFamilies.en.ui },
    { role: 'familyReading', name: 'Newsreader', css: fontFamilies.en.reading },
  ],
  ar: [
    { role: 'familyDisplay', name: 'Alexandria', css: fontFamilies.ar.display },
    { role: 'familyUi', name: 'Alexandria', css: fontFamilies.ar.ui },
    { role: 'familyReading', name: 'Noto Sans Arabic', css: fontFamilies.ar.reading },
  ],
};

function stepFamily(locale: LocaleCode, step: TypeStepName): string {
  const f = fontFamilies[locale];
  return step === 'display' || step === 'h1' || step === 'h2' ? f.display : f.ui;
}

function meta(locale: LocaleCode, step: TypeStepName): string {
  const s = typeScale[locale][step];
  const tracking = s.letterSpacing === undefined ? '' : ` · ${s.letterSpacing}em`;
  return `${s.size}px · ${s.weight} · ${s.lineHeight}${tracking}`;
}

function visibleSteps(locale: LocaleCode): TypeStepName[] {
  return STEP_NAMES.filter((step) =>
    matchesQuery(
      state.query,
      step,
      t(STEP_LABELS[step]),
      meta(locale, step),
      SAMPLES[locale][step],
    ),
  );
}

const settings = computed(() => ({
  theme: state.theme,
  fontSize: state.fontSize,
  lineSpacing: state.lineSpacing,
}));
const readingStyle = (locale: LocaleCode): Record<string, string> => ({
  ...readingCssVars(settings.value, locale),
});
const SAMPLE_DATE = new Date(Date.UTC(2025, 8, 27));
</script>

<template>
  <div class="sc-page">
    <SectionBlock id="type-scale" :title="t('typeScale')" :lead="t('typeLead')">
      <div class="sc-toolbar"><TokenSearch /></div>
      <div class="sc-grid sc-grid--two">
        <ThemeScope v-for="locale in LOCALES" :key="locale" :locale="locale" class="sc-card">
          <h3 class="sc-card__title">
            {{ locale === 'ar' ? 'العربية · RTL' : 'English · LTR' }}
          </h3>
          <ul class="sc-families" dir="ltr">
            <li v-for="family in FAMILY_NAMES[locale]" :key="family.role">
              <span class="sc-families__role">{{ t(family.role) }}</span>
              <strong :style="{ fontFamily: family.css }">{{ family.name }}</strong>
            </li>
          </ul>
          <p v-if="visibleSteps(locale).length === 0" class="sc-empty">{{ t('noResults') }}</p>
          <div v-for="step in visibleSteps(locale)" :key="step" class="sc-type-row">
            <div class="sc-type-row__meta">
              <strong>{{ t(STEP_LABELS[step]) }}</strong>
              <span dir="ltr">{{ meta(locale, step) }}</span>
              <CopyButton
                compact
                :value="`--ag-${step}-size: ${typeScale[locale][step].size}px; --ag-${step}-weight: ${typeScale[locale][step].weight}; --ag-${step}-lh: ${typeScale[locale][step].lineHeight};`"
                :label="`--ag-${step}-*`"
              />
            </div>
            <div
              class="sc-type-row__sample"
              :style="{
                fontFamily: stepFamily(locale, step),
                fontSize: `${typeScale[locale][step].size}px`,
                fontWeight: typeScale[locale][step].weight,
                lineHeight: typeScale[locale][step].lineHeight,
                letterSpacing:
                  typeScale[locale][step].letterSpacing === undefined
                    ? undefined
                    : `${typeScale[locale][step].letterSpacing}em`,
              }"
            >
              {{ SAMPLES[locale][step] }}
            </div>
          </div>
        </ThemeScope>
      </div>
    </SectionBlock>

    <SectionBlock id="type-reading" :title="t('readingTitle')" :lead="t('readingLead')">
      <div class="sc-card"><ReadingControls /></div>
      <div class="sc-grid sc-grid--two">
        <ThemeScope v-for="locale in LOCALES" :key="locale" :locale="locale" class="sc-card">
          <h3 class="sc-card__title">
            {{ locale === 'ar' ? 'العربية · RTL' : 'English · LTR' }}
            <span class="sc-card__meta" dir="ltr">
              {{ readingStyle(locale)['--ag-reading-size'] }} /
              {{ readingStyle(locale)['--ag-reading-lh'] }}
            </span>
          </h3>
          <div class="sc-reading" :style="readingStyle(locale)">
            <p v-for="paragraph in READING_SAMPLE[locale]" :key="paragraph">{{ paragraph }}</p>
          </div>
        </ThemeScope>
      </div>
    </SectionBlock>

    <SectionBlock id="type-rules" :title="t('numeralsTitle')" :lead="t('numeralsLead')">
      <div class="sc-grid sc-grid--two">
        <ThemeScope v-for="locale in LOCALES" :key="locale" :locale="locale" class="sc-card">
          <h3 class="sc-card__title">{{ locale === 'ar' ? 'العربية' : 'English' }}</h3>
          <dl class="sc-dl">
            <dt>{{ t('numberLabel') }}</dt>
            <dd>{{ formatNumber(1248, locale) }}</dd>
            <dt>{{ t('percentLabel') }}</dt>
            <dd>{{ formatPercent(0.34, locale) }}</dd>
            <dt>{{ t('dateLabel') }}</dt>
            <dd>{{ formatDate(SAMPLE_DATE, locale) }}</dd>
            <dt>{{ t('patternRowLabel') }}</dt>
            <dd dir="ltr">R9: 10 sc, 3 inc, 18 sc, 3 inc, 8 sc (48)</dd>
          </dl>
        </ThemeScope>
      </div>
      <ul class="sc-rules">
        <li>{{ t('rule1') }}</li>
        <li>{{ t('rule2') }}</li>
        <li>{{ t('rule3') }}</li>
        <li>{{ t('rule4') }}</li>
      </ul>
    </SectionBlock>
  </div>
</template>
