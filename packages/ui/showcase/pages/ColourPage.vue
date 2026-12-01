<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  CONTRAST_PAIRS,
  THEME_NAMES,
  colors,
  cssName,
  type ColorTokens,
  type ThemeName,
} from '@amigurumi/design-tokens';
import { AgBadge, AgButton, AgChip, AgSegmented } from '../../src/index.ts';
import CopyButton from '../components/CopyButton.vue';
import SectionBlock from '../components/SectionBlock.vue';
import ThemeScope from '../components/ThemeScope.vue';
import TokenSearch from '../components/TokenSearch.vue';
import { t, type StringKey } from '../i18n.ts';
import { formatRatio, gradeContrast, type TokenName } from '../scope.ts';
import { matchesQuery } from '../search.ts';
import { state } from '../state.ts';

interface Group {
  key: StringKey;
  tokens: TokenName[];
}

const GROUPS: Group[] = [
  { key: 'groupSurfaces', tokens: ['bg', 'surf', 'sunk'] },
  { key: 'groupText', tokens: ['ink', 'ink2', 'mut'] },
  { key: 'groupLines', tokens: ['line', 'line2'] },
  { key: 'groupBrand', tokens: ['pri', 'priD', 'onpri', 'soft'] },
  { key: 'groupAccent', tokens: ['sage', 'sageT', 'apr', 'aprT'] },
  { key: 'groupSemantic', tokens: ['success', 'warning', 'error', 'info'] },
  { key: 'groupHighlight', tokens: ['hlYellow', 'hlPink', 'hlGreen', 'hlBlue', 'hlLilac'] },
];

const TOKEN_NAMES = Object.keys(colors.light) as TokenName[];

const view = ref<'side' | 'active'>('side');
const shownThemes = computed<readonly ThemeName[]>(() =>
  view.value === 'side' ? THEME_NAMES : [state.theme],
);

const viewOptions = computed(() => [
  { value: 'side', label: t('viewSideBySide') },
  { value: 'active', label: t('viewActiveTheme') },
]);

const visibleGroups = computed(() =>
  GROUPS.map((group) => ({
    ...group,
    tokens: group.tokens.filter((token) =>
      matchesQuery(
        state.query,
        token,
        `--ag-${cssName(token)}`,
        ...THEME_NAMES.map((theme) => colors[theme][token]),
      ),
    ),
  })).filter((group) => group.tokens.length > 0),
);

const themeLabel = (theme: ThemeName): string => t(`theme_${theme}`);

// custom pair checker
const checkFg = ref<TokenName>('ink');
const checkBg = ref<TokenName>('bg');
const custom = computed(() => {
  const theme = colors[state.theme];
  return gradeContrast(theme[checkFg.value], theme[checkBg.value]);
});

function gradeTone(level: string): 'sage' | 'apricot' | 'error' {
  return level === 'AAA' || level === 'AA' ? 'sage' : level === 'AA-large' ? 'apricot' : 'error';
}
function gradeLabel(level: string): string {
  return level === 'fail' ? t('gradeFail') : level === 'AA-large' ? t('gradeAaLarge') : level;
}
const hex = (theme: ThemeName, token: keyof ColorTokens): string => colors[theme][token];
</script>

<template>
  <div class="sc-page">
    <SectionBlock id="colour-tokens" :title="t('colourTokens')" :lead="t('colourLead')">
      <div class="sc-toolbar">
        <TokenSearch />
        <AgSegmented v-model="view" :options="viewOptions" :label="t('colourView')" />
      </div>

      <p v-if="visibleGroups.length === 0" class="sc-empty">{{ t('noResults') }}</p>

      <div v-for="group in visibleGroups" :key="group.key" class="sc-card sc-table-card">
        <h3 class="sc-card__title">{{ t(group.key) }}</h3>
        <div class="sc-table-scroll">
          <table class="sc-table">
            <thead>
              <tr>
                <th scope="col">{{ t('token') }}</th>
                <th v-for="theme in shownThemes" :key="theme" scope="col">
                  {{ themeLabel(theme) }}
                </th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="token in group.tokens" :key="token">
                <th scope="row" class="sc-token-name">
                  <code dir="ltr">--ag-{{ cssName(token) }}</code>
                  <CopyButton
                    compact
                    :value="`var(--ag-${cssName(token)})`"
                    :label="`--ag-${cssName(token)}`"
                  />
                </th>
                <td v-for="theme in shownThemes" :key="theme">
                  <div class="sc-swatch-cell">
                    <span
                      class="sc-swatch"
                      :style="{ background: hex(theme, token) }"
                      role="img"
                      :aria-label="`${token} ${themeLabel(theme)} ${hex(theme, token)}`"
                    />
                    <code dir="ltr">{{ hex(theme, token) }}</code>
                    <CopyButton compact :value="hex(theme, token)" />
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </SectionBlock>

    <SectionBlock id="colour-contrast" :title="t('contrastTitle')" :lead="t('contrastLead')">
      <div class="sc-grid sc-grid--themes">
        <ThemeScope v-for="theme in shownThemes" :key="theme" :theme="theme" class="sc-themed-card">
          <h3 class="sc-card__title">{{ themeLabel(theme) }}</h3>
          <ul class="sc-contrast-list">
            <li v-for="[fg, bg] in CONTRAST_PAIRS" :key="`${fg}-${bg}`">
              <span
                class="sc-contrast-sample"
                :style="{ color: hex(theme, fg), background: hex(theme, bg) }"
                aria-hidden="true"
                >Aa أب</span
              >
              <span class="sc-contrast-pair" dir="ltr">{{ fg }} / {{ bg }}</span>
              <span class="sc-contrast-ratio" dir="ltr">
                {{ formatRatio(gradeContrast(hex(theme, fg), hex(theme, bg)).ratio) }}
              </span>
              <AgBadge :tone="gradeTone(gradeContrast(hex(theme, fg), hex(theme, bg)).level)">
                {{ gradeLabel(gradeContrast(hex(theme, fg), hex(theme, bg)).level) }}
              </AgBadge>
            </li>
          </ul>
        </ThemeScope>
      </div>

      <div class="sc-card">
        <h3 class="sc-card__title">{{ t('checkerTitle') }} ({{ themeLabel(state.theme) }})</h3>
        <div class="sc-checker">
          <label class="sc-select">
            <span>{{ t('foreground') }}</span>
            <select v-model="checkFg">
              <option v-for="name in TOKEN_NAMES" :key="name" :value="name">{{ name }}</option>
            </select>
          </label>
          <label class="sc-select">
            <span>{{ t('background') }}</span>
            <select v-model="checkBg">
              <option v-for="name in TOKEN_NAMES" :key="name" :value="name">{{ name }}</option>
            </select>
          </label>
          <div
            class="sc-checker__preview"
            :style="{
              color: colors[state.theme][checkFg],
              background: colors[state.theme][checkBg],
            }"
          >
            <strong>Aa أب</strong>
            <span>{{ t('sampleText') }}</span>
          </div>
          <div class="sc-checker__result" aria-live="polite">
            <strong dir="ltr">{{ formatRatio(custom.ratio) }}</strong>
            <AgBadge :tone="gradeTone(custom.level)">{{ gradeLabel(custom.level) }}</AgBadge>
          </div>
        </div>
      </div>
    </SectionBlock>

    <SectionBlock id="colour-preview" :title="t('previewTitle')" :lead="t('previewLead')">
      <div class="sc-grid sc-grid--themes">
        <ThemeScope
          v-for="theme in THEME_NAMES"
          :key="theme"
          :theme="theme"
          class="sc-themed-card sc-preview"
        >
          <h3 class="sc-card__title">{{ themeLabel(theme) }}</h3>
          <p class="sc-preview__text">{{ t('sampleText') }}</p>
          <p class="sc-preview__muted">{{ t('sampleMuted') }}</p>
          <div class="sc-row">
            <AgButton size="sm">{{ t('primary') }}</AgButton>
            <AgButton size="sm" variant="secondary">{{ t('secondary') }}</AgButton>
            <AgButton size="sm" variant="soft">{{ t('soft') }}</AgButton>
          </div>
          <div class="sc-row">
            <AgChip :selected="true">{{ t('selected') }}</AgChip>
            <AgChip>{{ t('default') }}</AgChip>
            <AgBadge tone="sage">sage</AgBadge>
            <AgBadge tone="apricot">apricot</AgBadge>
            <AgBadge tone="primary">primary</AgBadge>
          </div>
          <div class="sc-row">
            <span
              v-for="name in ['Yellow', 'Pink', 'Green', 'Blue', 'Lilac']"
              :key="name"
              class="sc-hl"
              :style="{ background: `var(--ag-hl-${name.toLowerCase()})` }"
              >{{ name }}</span
            >
          </div>
        </ThemeScope>
      </div>
    </SectionBlock>
  </div>
</template>
