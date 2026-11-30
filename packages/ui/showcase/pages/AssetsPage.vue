<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import {
  AgBadge,
  AgChip,
  AgSwitch,
  PhotoImage,
  assets,
  type AssetEntry,
  type AssetStatus,
} from '../../src/index.ts';
import CopyButton from '../components/CopyButton.vue';
import SectionBlock from '../components/SectionBlock.vue';
import TokenSearch from '../components/TokenSearch.vue';
import {
  ASSET_STATUSES,
  BLOCKED_FILE,
  STATUS_MEANING,
  STATUS_RULE,
  STATUS_TONE,
} from '../data/licences.ts';
import { t } from '../i18n.ts';
import { matchesQuery } from '../search.ts';
import { state } from '../state.ts';

type GroupName = keyof typeof assets;
interface Row {
  group: GroupName;
  key: string;
  entry: AssetEntry;
}

const GROUPS = Object.keys(assets) as GroupName[];
const rows: Row[] = GROUPS.flatMap((group) => {
  const entries: Record<string, AssetEntry> = assets[group];
  return Object.entries(entries).map(([key, entry]) => ({ group, key, entry }));
});

const groupFilter = ref<GroupName | 'all'>('all');
const statusFilter = ref<AssetStatus | 'all'>('all');
const simulateMissing = ref(false);
const presence = reactive<Record<string, boolean | undefined>>({});

const counts = computed(
  () =>
    Object.fromEntries(
      ASSET_STATUSES.map((s) => [s, rows.filter((r) => r.entry.status === s).length]),
    ) as Record<AssetStatus, number>,
);

const visible = computed(() =>
  rows.filter(
    (r) =>
      (groupFilter.value === 'all' || r.group === groupFilter.value) &&
      (statusFilter.value === 'all' || r.entry.status === statusFilter.value) &&
      matchesQuery(state.query, r.key, r.entry.src, r.entry.alt.en, r.entry.alt.ar, r.entry.status),
  ),
);

function srcFor(entry: AssetEntry): string {
  return simulateMissing.value ? `/__missing__${entry.src}` : entry.src;
}

function ratioFor(row: Row): string {
  return row.group === 'photos' ? '4 / 5' : '1 / 1';
}

/** Detects which register files exist in `assets-private/` (the public dir) by loading each one. */
onMounted(() => {
  for (const row of rows) {
    const probe = new Image();
    probe.onload = () => {
      presence[row.entry.src] = true;
    };
    probe.onerror = () => {
      presence[row.entry.src] = false;
    };
    probe.src = row.entry.src;
  }
});

const foundCount = computed(() => rows.filter((r) => presence[r.entry.src] === true).length);
</script>

<template>
  <div class="sc-page">
    <SectionBlock id="assets-status" :title="t('assetsTitle')" :lead="t('assetsLead')">
      <div class="sc-card">
        <h3 class="sc-card__title">{{ t('licenceStatuses') }}</h3>
        <ul class="sc-status-list">
          <li v-for="status in ASSET_STATUSES" :key="status">
            <AgBadge :tone="STATUS_TONE[status]">{{ status }}</AgBadge>
            <span class="sc-status-list__text">{{ t(STATUS_MEANING[status]) }}</span>
            <strong class="sc-status-list__rule">{{ t(STATUS_RULE[status]) }}</strong>
            <span class="sc-status-list__count" dir="ltr">{{ counts[status] }}</span>
          </li>
        </ul>
        <p class="sc-note">{{ t('assetsHonesty') }}</p>
      </div>
    </SectionBlock>

    <SectionBlock id="assets-register" :title="t('registerTitle')">
      <div class="sc-toolbar sc-toolbar--stack">
        <TokenSearch />
        <div class="sc-chip-row" role="group" :aria-label="t('filterGroup')">
          <AgChip :selected="groupFilter === 'all'" @click="groupFilter = 'all'">{{
            t('all')
          }}</AgChip>
          <AgChip
            v-for="group in GROUPS"
            :key="group"
            :selected="groupFilter === group"
            @click="groupFilter = group"
            >{{ group }}</AgChip
          >
        </div>
        <div class="sc-chip-row" role="group" :aria-label="t('filterStatus')">
          <AgChip :selected="statusFilter === 'all'" @click="statusFilter = 'all'">{{
            t('all')
          }}</AgChip>
          <AgChip
            v-for="status in ASSET_STATUSES"
            :key="status"
            :selected="statusFilter === status"
            @click="statusFilter = status"
            >{{ status }}</AgChip
          >
        </div>
        <AgSwitch v-model="simulateMissing" :label="t('simulateFreshClone')" />
        <p class="sc-note" role="status">
          {{ t('filesFound') }}: <strong dir="ltr">{{ foundCount }}/{{ rows.length }}</strong>
        </p>
      </div>

      <p v-if="visible.length === 0" class="sc-empty">{{ t('noResults') }}</p>
      <ul class="sc-assets">
        <li v-for="row in visible" :key="`${row.group}-${row.key}`" class="sc-asset">
          <div class="sc-asset__photo">
            <PhotoImage
              :src="srcFor(row.entry)"
              :alt="row.entry.alt[state.locale]"
              :ratio="ratioFor(row)"
              :position="row.entry.focus ?? '50% 50%'"
              :missing-label="t('photoMissing')"
            />
          </div>
          <div class="sc-asset__meta">
            <div class="sc-asset__badges">
              <AgBadge :tone="STATUS_TONE[row.entry.status]">{{ row.entry.status }}</AgBadge>
              <AgBadge v-if="presence[row.entry.src] === false || simulateMissing" tone="neutral">{{
                t('fileMissing')
              }}</AgBadge>
            </div>
            <strong class="sc-asset__name">{{ row.entry.alt[state.locale] }}</strong>
            <span class="sc-asset__path">
              <code dir="ltr">{{ row.entry.src }}</code>
              <CopyButton compact :value="row.entry.src" />
            </span>
            <span class="sc-asset__group" dir="ltr">assets.{{ row.group }}.{{ row.key }}</span>
          </div>
        </li>
      </ul>

      <div class="sc-card sc-blocked">
        <div class="sc-blocked__photo">
          <PhotoImage
            :src="null"
            :alt="BLOCKED_FILE"
            ratio="4 / 5"
            :missing-label="t('neverRendered')"
          />
        </div>
        <div>
          <AgBadge tone="error">blocked</AgBadge>
          <p class="sc-note">{{ t('blockedExplain') }}</p>
          <code dir="ltr">{{ BLOCKED_FILE }}</code>
        </div>
      </div>
    </SectionBlock>
  </div>
</template>
