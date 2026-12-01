<script setup lang="ts">
import { computed, reactive } from 'vue';
import { Bookmark, CircleAlert, CircleCheck, WifiOff } from '@lucide/vue';
import {
  AgButton,
  AgCard,
  AgDivider,
  AgInput,
  AgSwitch,
  AgToast,
  StatePanel,
} from '../../src/index.ts';
import Playground from '../components/Playground.vue';
import SectionBlock from '../components/SectionBlock.vue';
import SelectControl from '../components/SelectControl.vue';
import StateGrid from '../components/StateGrid.vue';
import { forced } from '../demoState.ts';
import { t } from '../i18n.ts';
import { usageSnippet } from '../snippet.ts';

const KINDS = ['empty', 'offline', 'error', 'success'] as const;
type Kind = (typeof KINDS)[number];
const KIND_TONE = {
  empty: 'primary',
  offline: 'info',
  error: 'error',
  success: 'success',
} as const;
const KIND_ICON = {
  empty: Bookmark,
  offline: WifiOff,
  error: CircleAlert,
  success: CircleCheck,
} as const;

const panel = reactive<{ kind: Kind; actions: boolean }>({ kind: 'empty', actions: true });
const panelSnippet = computed(() =>
  usageSnippet(
    'StatePanel',
    { title: t(`kind_${panel.kind}_title`), tone: KIND_TONE[panel.kind] },
    { tone: 'primary' },
  ),
);

const toast = reactive<{
  tone: 'success' | 'info' | 'error';
  message: string;
  action: boolean;
  dismiss: boolean;
}>({
  tone: 'success',
  message: 'Saved to My Library',
  action: true,
  dismiss: false,
});
const toastSnippet = computed(() =>
  usageSnippet(
    'AgToast',
    {
      message: toast.message,
      tone: toast.tone,
      actionLabel: toast.action ? t('undo') : undefined,
      dismissLabel: toast.dismiss ? t('close') : undefined,
    },
    { tone: 'success' },
  ),
);

const card = reactive<{
  as: 'div' | 'article' | 'a' | 'button';
  padding: 'none' | 'sm' | 'md' | 'lg';
  raised: boolean;
  selected: boolean;
}>({
  as: 'button',
  padding: 'md',
  raised: false,
  selected: false,
});
const cardSnippet = computed(() =>
  usageSnippet(
    'AgCard',
    { as: card.as, padding: card.padding, raised: card.raised, selected: card.selected },
    { as: 'div', padding: 'md', raised: false, selected: false },
  ),
);
</script>

<template>
  <SectionBlock id="comp-feedback" :title="t('feedback')" :lead="t('feedbackLead')">
    <Playground title="StatePanel" :snippet="panelSnippet">
      <template #controls>
        <SelectControl v-model="panel.kind" :label="t('kind')" :options="KINDS" />
        <AgSwitch v-model="panel.actions" :label="t('withAction')" />
      </template>
      <div class="sc-panel-frame">
        <StatePanel
          :title="t(`kind_${panel.kind}_title`)"
          :body="t(`kind_${panel.kind}_body`)"
          :tone="KIND_TONE[panel.kind]"
        >
          <template #icon>
            <component :is="KIND_ICON[panel.kind]" :size="28" :stroke-width="1.75" />
          </template>
          <AgButton
            v-if="panel.actions"
            size="sm"
            :variant="panel.kind === 'empty' || panel.kind === 'success' ? 'soft' : 'secondary'"
          >
            {{ t(`kind_${panel.kind}_action`) }}
          </AgButton>
        </StatePanel>
      </div>
    </Playground>

    <div class="sc-card">
      <h3 class="sc-card__title">{{ t('allKinds') }} · StatePanel</h3>
      <div class="sc-grid sc-grid--four">
        <div v-for="kind in KINDS" :key="kind" class="sc-panel-frame">
          <StatePanel
            :title="t(`kind_${kind}_title`)"
            :body="t(`kind_${kind}_body`)"
            :tone="KIND_TONE[kind]"
          >
            <template #icon
              ><component :is="KIND_ICON[kind]" :size="28" :stroke-width="1.75"
            /></template>
          </StatePanel>
        </div>
      </div>
    </div>

    <Playground title="AgToast" :snippet="toastSnippet">
      <template #controls>
        <SelectControl
          v-model="toast.tone"
          :label="t('tone')"
          :options="['success', 'info', 'error']"
        />
        <AgInput v-model="toast.message" :label="t('message')" />
        <AgSwitch v-model="toast.action" :label="t('withAction')" />
        <AgSwitch v-model="toast.dismiss" :label="t('withDismiss')" />
      </template>
      <div class="sc-wide">
        <AgToast
          :tone="toast.tone"
          :message="toast.message"
          :action-label="toast.action ? t('undo') : undefined"
          :dismiss-label="toast.dismiss ? t('close') : undefined"
        />
      </div>
    </Playground>

    <Playground title="AgCard" :snippet="cardSnippet">
      <template #controls>
        <SelectControl
          v-model="card.as"
          :label="t('element')"
          :options="['div', 'article', 'a', 'button']"
        />
        <SelectControl
          v-model="card.padding"
          :label="t('padding')"
          :options="['none', 'sm', 'md', 'lg']"
        />
        <AgSwitch v-model="card.raised" :label="t('raised')" />
        <AgSwitch v-model="card.selected" :label="t('selected')" />
      </template>
      <div class="sc-wide">
        <AgCard
          :as="card.as"
          :padding="card.padding"
          :raised="card.raised"
          :selected="card.selected"
          :href="card.as === 'a' ? '#/components' : undefined"
        >
          <strong>{{ t('cardTitle') }}</strong>
          <p class="sc-note">{{ t('cardBody') }}</p>
        </AgCard>
      </div>
    </Playground>

    <div class="sc-card">
      <h3 class="sc-card__title">{{ t('stateMatrix') }} · AgCard (button)</h3>
      <StateGrid :states="['default', 'hover', 'focus', 'pressed', 'selected']">
        <template #default="{ state }">
          <AgCard as="button" :selected="state === 'selected'" :data-state="forced(state)">{{
            t('cardTitle')
          }}</AgCard>
        </template>
      </StateGrid>
      <h3 class="sc-card__title">AgDivider</h3>
      <AgDivider />
      <div class="sc-row">
        <span>{{ t('sectionOne') }}</span>
        <AgDivider orientation="vertical" />
        <span>{{ t('sectionTwo') }}</span>
      </div>
    </div>
  </SectionBlock>
</template>
