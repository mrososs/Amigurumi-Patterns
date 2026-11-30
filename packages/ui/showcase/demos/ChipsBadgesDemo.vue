<script setup lang="ts">
import { computed, reactive } from 'vue';
import { AgBadge, AgChip, AgInput, AgSwitch } from '../../src/index.ts';
import Playground from '../components/Playground.vue';
import SectionBlock from '../components/SectionBlock.vue';
import SelectControl from '../components/SelectControl.vue';
import StateGrid from '../components/StateGrid.vue';
import { forced, type DemoState } from '../demoState.ts';
import { t } from '../i18n.ts';
import { usageSnippet } from '../snippet.ts';

const TONES = ['neutral', 'primary', 'sage', 'apricot', 'info', 'warning', 'error'] as const;
const STATES: DemoState[] = ['default', 'hover', 'focus', 'pressed', 'selected', 'disabled'];

const chip = reactive<{
  selected: boolean;
  tone: 'ink' | 'soft';
  disabled: boolean;
  as: 'button' | 'span';
  label: string;
}>({
  selected: false,
  tone: 'ink',
  disabled: false,
  as: 'button',
  label: 'Animals',
});
const badge = reactive<{ tone: (typeof TONES)[number]; label: string }>({
  tone: 'sage',
  label: 'Published',
});

const chipSnippet = computed(() =>
  usageSnippet(
    'AgChip',
    { selected: chip.selected, tone: chip.tone, disabled: chip.disabled, as: chip.as },
    { selected: false, tone: 'ink', disabled: false, as: 'button' },
    chip.label,
  ),
);
const badgeSnippet = computed(() =>
  usageSnippet('AgBadge', { tone: badge.tone }, { tone: 'neutral' }, badge.label),
);
</script>

<template>
  <SectionBlock id="comp-chips" :title="t('chipsBadges')" :lead="t('chipsLead')">
    <Playground title="AgChip" :snippet="chipSnippet">
      <template #controls>
        <SelectControl v-model="chip.tone" :label="t('tone')" :options="['ink', 'soft']" />
        <SelectControl v-model="chip.as" :label="t('element')" :options="['button', 'span']" />
        <AgSwitch v-model="chip.selected" :label="t('selected')" />
        <AgSwitch v-model="chip.disabled" :label="t('disabled')" />
        <AgInput v-model="chip.label" :label="t('labelText')" />
      </template>
      <AgChip :selected="chip.selected" :tone="chip.tone" :disabled="chip.disabled" :as="chip.as">
        {{ chip.label }}
      </AgChip>
    </Playground>

    <div class="sc-card">
      <h3 class="sc-card__title">{{ t('stateMatrix') }} · AgChip</h3>
      <StateGrid :states="STATES">
        <template #default="{ state }">
          <AgChip
            :selected="state === 'selected'"
            :disabled="state === 'disabled'"
            :data-state="forced(state)"
          >
            {{ t('chipSample') }}
          </AgChip>
        </template>
      </StateGrid>
      <div class="sc-row">
        <AgChip :selected="true" tone="soft">{{ t('chipSample') }} · soft</AgChip>
        <AgChip as="span">{{ t('chipSample') }} · span</AgChip>
      </div>
    </div>

    <Playground title="AgBadge" :snippet="badgeSnippet">
      <template #controls>
        <SelectControl v-model="badge.tone" :label="t('tone')" :options="TONES" />
        <AgInput v-model="badge.label" :label="t('labelText')" />
      </template>
      <AgBadge :tone="badge.tone">{{ badge.label }}</AgBadge>
    </Playground>

    <div class="sc-card">
      <h3 class="sc-card__title">{{ t('allTones') }} · AgBadge</h3>
      <div class="sc-row">
        <AgBadge v-for="tone in TONES" :key="tone" :tone="tone">{{ tone }}</AgBadge>
      </div>
    </div>
  </SectionBlock>
</template>
