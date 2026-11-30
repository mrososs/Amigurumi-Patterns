<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { House } from '@lucide/vue';
import {
  ICON_STROKE,
  breakpoints,
  elevation,
  iconSizes,
  layout,
  motion,
  radii,
  space,
} from '@amigurumi/design-tokens';
import { formatNumber } from '@amigurumi/localization';
import { AgBadge, AgButton } from '../../src/index.ts';
import CopyButton from '../components/CopyButton.vue';
import SectionBlock from '../components/SectionBlock.vue';
import TokenSearch from '../components/TokenSearch.vue';
import { useViewportWidth } from '../composables.ts';
import { ICONS } from '../data/icons.ts';
import { t, type StringKey } from '../i18n.ts';
import { matchesQuery } from '../search.ts';
import { state } from '../state.ts';

const q = (...fields: (string | number)[]): boolean => matchesQuery(state.query, ...fields);

const spaceRows = computed(() =>
  Object.entries(space).filter(([k, v]) => q(`space-${k}`, `${v}px`, 'spacing')),
);
const radiiRows = computed(() =>
  Object.entries(radii).filter(([k, v]) => q(`radius-${k}`, `${v}px`, 'radius', 'radii')),
);
const elevationRows = computed(() =>
  Object.entries(elevation).filter(([k, v]) => q(k, v, 'elevation', 'shadow')),
);
const motionRows = computed(() =>
  Object.entries(motion).filter(([k, v]) => q(`motion-${k}`, `${v}ms`, 'motion', 'duration')),
);
const iconSizeRows = computed(() =>
  Object.entries(iconSizes).filter(([k, v]) => q(`icon-${k}`, `${v}px`, 'icon size')),
);
const icons = computed(() => ICONS.filter((icon) => q(icon.name, 'lucide', 'icon')));

interface BreakpointRow {
  key: keyof typeof breakpoints;
  label: StringKey;
  detail: StringKey;
}
const BREAKPOINT_ROWS: BreakpointRow[] = [
  { key: 'phone', label: 'bpPhone', detail: 'bpPhoneDetail' },
  { key: 'large', label: 'bpLarge', detail: 'bpLargeDetail' },
  { key: 'tablet', label: 'bpTablet', detail: 'bpTabletDetail' },
  { key: 'dashboard', label: 'bpDashboard', detail: 'bpDashboardDetail' },
];
const breakpointRows = computed(() =>
  BREAKPOINT_ROWS.filter((row) =>
    q(
      row.key,
      `bp-${row.key}`,
      `${breakpoints[row.key]}`,
      t(row.label),
      t(row.detail),
      'breakpoint',
    ),
  ),
);

const viewport = useViewportWidth();
const activeBreakpoint = computed(() => {
  const keys = Object.keys(breakpoints) as (keyof typeof breakpoints)[];
  const reached = keys.filter((key) => viewport.value >= breakpoints[key]);
  return reached[reached.length - 1];
});

const GRIDS = [
  { key: 'phone', columns: 4, margin: 20, width: 360 },
  { key: 'tablet', columns: 8, margin: 32, width: 768 },
  { key: 'dashboard', columns: 12, margin: 32, width: 1180 },
] as const;

const probe = ref<HTMLElement | null>(null);
const safe = ref({ top: '0px', bottom: '0px', left: '0px', right: '0px' });
onMounted(() => {
  const el = probe.value;
  if (!el) return;
  const cs = getComputedStyle(el);
  safe.value = {
    top: cs.paddingTop,
    bottom: cs.paddingBottom,
    left: cs.paddingLeft,
    right: cs.paddingRight,
  };
});

const showTouch = computed(() =>
  q('touch', 'target', 'safe area', 'phone', 'bottom nav', 'mini player'),
);
const dur = ref(false);
</script>

<template>
  <div class="sc-page">
    <div class="sc-toolbar"><TokenSearch /></div>

    <SectionBlock
      v-if="spaceRows.length"
      id="layout-space"
      :title="t('spacing')"
      :lead="t('spacingLead')"
    >
      <div class="sc-card">
        <ul class="sc-bars">
          <li v-for="[key, value] in spaceRows" :key="key">
            <code dir="ltr">space-{{ key }}</code>
            <span dir="ltr" class="sc-bars__px">{{ value }}px</span>
            <span class="sc-bars__bar" :style="{ inlineSize: `${value}px` }" />
            <CopyButton compact :value="`var(--ag-space-${key})`" :label="`--ag-space-${key}`" />
          </li>
        </ul>
      </div>
    </SectionBlock>

    <SectionBlock v-if="radiiRows.length" id="layout-radii" :title="t('radii')">
      <div class="sc-card sc-tiles">
        <figure v-for="[key, value] in radiiRows" :key="key" class="sc-tile">
          <span class="sc-tile__box" :style="{ borderRadius: `${value}px` }" />
          <figcaption>
            <code dir="ltr">radius-{{ key }}</code>
            <span dir="ltr">{{ key === 'pill' ? t('full') : `${value}px` }}</span>
            <CopyButton compact :value="`var(--ag-radius-${key})`" :label="`--ag-radius-${key}`" />
          </figcaption>
        </figure>
      </div>
    </SectionBlock>

    <SectionBlock v-if="elevationRows.length" id="layout-elevation" :title="t('elevation')">
      <div class="sc-card sc-tiles">
        <figure v-for="[key, value] in elevationRows" :key="key" class="sc-tile">
          <span
            class="sc-tile__box sc-tile__box--lift"
            :style="{ boxShadow: key === 'e0' ? 'none' : `var(--ag-${key})` }"
          />
          <figcaption>
            <code dir="ltr">{{ key }}</code>
            <span dir="ltr" class="sc-tile__value">{{ value }}</span>
            <CopyButton compact :value="`var(--ag-${key})`" :label="`--ag-${key}`" />
          </figcaption>
        </figure>
      </div>
    </SectionBlock>

    <SectionBlock
      v-if="breakpointRows.length"
      id="layout-breakpoints"
      :title="t('breakpoints')"
      :lead="t('breakpointsLead')"
    >
      <div class="sc-card">
        <p class="sc-live">
          {{ t('viewportNow') }}:
          <strong dir="ltr">{{ formatNumber(viewport, 'en') }}px</strong>
          <AgBadge tone="primary">{{ activeBreakpoint }}</AgBadge>
        </p>
        <ul class="sc-bp">
          <li
            v-for="row in breakpointRows"
            :key="row.key"
            :class="{ 'is-active': activeBreakpoint === row.key }"
          >
            <code dir="ltr">bp-{{ row.key }}</code>
            <strong dir="ltr">{{ breakpoints[row.key] }}px</strong>
            <span>{{ t(row.label) }}: {{ t(row.detail) }}</span>
            <CopyButton compact :value="`var(--ag-bp-${row.key})`" :label="`--ag-bp-${row.key}`" />
          </li>
        </ul>
      </div>
      <div class="sc-card">
        <h3 class="sc-card__title">{{ t('gridTitle') }}</h3>
        <div class="sc-grids">
          <figure v-for="grid in GRIDS" :key="grid.key" class="sc-gridfig">
            <div
              class="sc-gridfig__frame"
              :style="{
                '--cols': grid.columns,
                '--margin': `${(grid.margin / grid.width) * 100}%`,
                '--frame':
                  grid.key === 'phone' ? '120px' : grid.key === 'tablet' ? '220px' : '100%',
              }"
              aria-hidden="true"
            >
              <span v-if="grid.key === 'dashboard'" class="sc-gridfig__side" />
              <span class="sc-gridfig__cols">
                <span v-for="n in grid.columns" :key="n" />
              </span>
            </div>
            <figcaption dir="ltr">
              {{ grid.key }} · {{ grid.columns }} col · {{ grid.margin }}px margin ·
              {{ layout.gutter }}px gutter<template v-if="grid.key === 'dashboard'">
                · {{ layout.sidebar }}px sidebar</template
              >
            </figcaption>
          </figure>
        </div>
      </div>
    </SectionBlock>

    <SectionBlock
      v-if="iconSizeRows.length || icons.length"
      id="layout-icons"
      :title="t('icons')"
      :lead="t('iconsLead')"
    >
      <div v-if="iconSizeRows.length" class="sc-card">
        <h3 class="sc-card__title">{{ t('iconSizes') }} · {{ t('stroke') }} {{ ICON_STROKE }}</h3>
        <ul class="sc-iconsizes">
          <li v-for="[key, value] in iconSizeRows" :key="key">
            <component :is="House" :size="value" :stroke-width="ICON_STROKE" aria-hidden="true" />
            <code dir="ltr">icon-{{ key }}</code>
            <span dir="ltr">{{ value }}px</span>
            <CopyButton compact :value="`var(--ag-icon-${key})`" :label="`--ag-icon-${key}`" />
          </li>
        </ul>
      </div>
      <div v-if="icons.length" class="sc-card">
        <h3 class="sc-card__title">
          {{ t('iconSet') }}
          <span class="sc-card__meta">{{ icons.length }}/{{ ICONS.length }}</span>
        </h3>
        <ul class="sc-iconset">
          <li v-for="icon in icons" :key="icon.name">
            <component
              :is="icon.component"
              :size="iconSizes.default"
              :stroke-width="ICON_STROKE"
              :class="{ 'sc-mirror': icon.directional }"
              aria-hidden="true"
            />
            <code dir="ltr">{{ icon.name }}</code>
            <AgBadge v-if="icon.directional" tone="info">{{ t('mirrors') }}</AgBadge>
          </li>
        </ul>
      </div>
    </SectionBlock>

    <SectionBlock v-if="motionRows.length" id="layout-motion" :title="t('motion')">
      <div class="sc-card sc-motion">
        <ul class="sc-bars">
          <li v-for="[key, value] in motionRows" :key="key">
            <code dir="ltr">motion-{{ key }}</code>
            <span dir="ltr" class="sc-bars__px">{{ value }}ms</span>
            <span
              class="sc-motion__dot"
              :class="{ 'is-on': dur }"
              :style="{ transitionDuration: `${value}ms` }"
            />
          </li>
        </ul>
        <AgButton size="sm" variant="secondary" @click="dur = !dur">{{ t('playMotion') }}</AgButton>
      </div>
    </SectionBlock>

    <SectionBlock
      v-if="showTouch"
      id="layout-mobile"
      :title="t('mobileTitle')"
      :lead="t('mobileLead')"
    >
      <div class="sc-grid sc-grid--two">
        <div class="sc-card sc-phone-card">
          <div class="sc-phone" aria-hidden="true">
            <div class="sc-phone__status" :style="{ blockSize: `${layout.safeArea.status}px` }">
              <span dir="ltr">{{ layout.safeArea.status }}px</span>
            </div>
            <div class="sc-phone__body">
              <span
                class="sc-phone__target"
                :style="{
                  inlineSize: `${layout.touchTarget}px`,
                  blockSize: `${layout.touchTarget}px`,
                }"
              >
                <span dir="ltr">{{ layout.touchTarget }}</span>
              </span>
            </div>
            <div class="sc-phone__player" :style="{ blockSize: `${layout.miniPlayer}px` }">
              <span dir="ltr">{{ layout.miniPlayer }}px</span>
            </div>
            <div class="sc-phone__nav" :style="{ blockSize: `${layout.bottomNav}px` }">
              <span dir="ltr">{{ layout.bottomNav }}px</span>
            </div>
            <div
              class="sc-phone__gesture"
              :style="{ blockSize: `${layout.safeArea.gestureMin}px` }"
            >
              <span dir="ltr"
                >{{ layout.safeArea.gestureMin }}-{{ layout.safeArea.gestureMax }}px</span
              >
            </div>
          </div>
        </div>
        <div class="sc-card">
          <h3 class="sc-card__title">{{ t('touchTitle') }}</h3>
          <ul class="sc-facts">
            <li>
              <strong dir="ltr">{{ layout.touchTarget }}px</strong> {{ t('factTarget') }}
            </li>
            <li>
              <strong dir="ltr">{{ layout.touchSpacing }}px</strong> {{ t('factSpacing') }}
            </li>
            <li>
              <strong dir="ltr">{{ layout.pageMargin }}px</strong> {{ t('factMargin') }} ·
              <strong dir="ltr">{{ layout.gutter }}px</strong> {{ t('factGutter') }}
            </li>
            <li>
              <strong dir="ltr">{{ layout.readerColumn }}px</strong> {{ t('factColumn') }} ·
              <strong dir="ltr">{{ layout.readerProgress }}px</strong> {{ t('factProgress') }}
            </li>
            <li>
              <strong dir="ltr">{{ layout.bottomNav }}px</strong> {{ t('factNav') }} ·
              <strong dir="ltr">{{ layout.miniPlayer }}px</strong> {{ t('factPlayer') }}
            </li>
          </ul>
          <div class="sc-row">
            <AgButton>{{ t('touchOk') }}</AgButton>
            <AgButton size="sm" variant="secondary">36px (sm)</AgButton>
          </div>
          <h3 class="sc-card__title">{{ t('safeAreaTitle') }}</h3>
          <div ref="probe" class="sc-probe" aria-hidden="true" />
          <dl class="sc-dl sc-dl--mono" dir="ltr">
            <dt>--ag-safe-top</dt>
            <dd>{{ safe.top }}</dd>
            <dt>--ag-safe-bottom</dt>
            <dd>{{ safe.bottom }}</dd>
            <dt>--ag-safe-left / right</dt>
            <dd>{{ safe.left }} / {{ safe.right }}</dd>
          </dl>
          <p class="sc-note">{{ t('safeAreaNote') }}</p>
        </div>
      </div>
    </SectionBlock>

    <p
      v-if="
        !spaceRows.length &&
        !radiiRows.length &&
        !elevationRows.length &&
        !breakpointRows.length &&
        !icons.length &&
        !iconSizeRows.length &&
        !motionRows.length &&
        !showTouch
      "
      class="sc-empty"
    >
      {{ t('noResults') }}
    </p>
  </div>
</template>
