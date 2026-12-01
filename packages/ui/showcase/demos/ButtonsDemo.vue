<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import { Headphones, Plus } from '@lucide/vue';
import { AgButton, AgIconButton, AgInput, AgSwitch } from '../../src/index.ts';
import Playground from '../components/Playground.vue';
import SectionBlock from '../components/SectionBlock.vue';
import SelectControl from '../components/SelectControl.vue';
import { forced, type DemoState } from '../demoState.ts';
import { t } from '../i18n.ts';
import { usageSnippet } from '../snippet.ts';

const VARIANTS = ['primary', 'secondary', 'soft', 'ghost', 'danger'] as const;
const SIZES = ['lg', 'md', 'sm'] as const;
const STATES: DemoState[] = ['default', 'hover', 'focus', 'pressed', 'disabled', 'loading'];
const ICON_VARIANTS = ['ghost', 'soft', 'solid'] as const;

const btn = reactive<{
  variant: (typeof VARIANTS)[number];
  size: (typeof SIZES)[number];
  disabled: boolean;
  loading: boolean;
  block: boolean;
  icon: boolean;
  label: string;
}>({
  variant: 'primary',
  size: 'md',
  disabled: false,
  loading: false,
  block: false,
  icon: false,
  label: 'Save pattern',
});

const icon = reactive<{
  variant: (typeof ICON_VARIANTS)[number];
  size: 'md' | 'sm';
  toggle: boolean;
  disabled: boolean;
}>({
  variant: 'soft',
  size: 'md',
  toggle: false,
  disabled: false,
});
const pressed = ref(false);

const btnSnippet = computed(() =>
  usageSnippet(
    'AgButton',
    {
      variant: btn.variant,
      size: btn.size,
      disabled: btn.disabled,
      loading: btn.loading,
      block: btn.block,
    },
    { variant: 'primary', size: 'md', disabled: false, loading: false, block: false },
    btn.label,
  ),
);
const iconSnippet = computed(() =>
  usageSnippet(
    'AgIconButton',
    {
      label: t('listen'),
      variant: icon.variant,
      size: icon.size,
      pressed: icon.toggle ? pressed.value : undefined,
      disabled: icon.disabled,
    },
    { variant: 'ghost', size: 'md', disabled: false },
  ),
);
</script>

<template>
  <SectionBlock id="comp-buttons" :title="t('buttons')" :lead="t('buttonsLead')">
    <Playground title="AgButton" :snippet="btnSnippet">
      <template #controls>
        <SelectControl v-model="btn.variant" :label="t('variant')" :options="VARIANTS" />
        <SelectControl v-model="btn.size" :label="t('size')" :options="SIZES" />
        <AgSwitch v-model="btn.disabled" :label="t('disabled')" />
        <AgSwitch v-model="btn.loading" :label="t('loading')" />
        <AgSwitch v-model="btn.block" :label="t('block')" />
        <AgSwitch v-model="btn.icon" :label="t('withIcon')" />
        <AgInput v-model="btn.label" :label="t('labelText')" />
      </template>
      <AgButton
        :variant="btn.variant"
        :size="btn.size"
        :disabled="btn.disabled"
        :loading="btn.loading"
        :block="btn.block"
      >
        <Plus v-if="btn.icon" :size="18" :stroke-width="1.75" aria-hidden="true" />{{ btn.label }}
      </AgButton>
    </Playground>

    <div class="sc-card">
      <h3 class="sc-card__title">{{ t('stateMatrix') }} · AgButton</h3>
      <div class="sc-table-scroll">
        <table class="sc-table sc-matrix">
          <thead>
            <tr>
              <th scope="col">{{ t('variant') }}</th>
              <th v-for="state in STATES" :key="state" scope="col">{{ t(`state_${state}`) }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="variant in VARIANTS" :key="variant">
              <th scope="row">
                <code dir="ltr">{{ variant }}</code>
              </th>
              <td v-for="state in STATES" :key="state">
                <AgButton
                  size="sm"
                  :variant="variant"
                  :disabled="state === 'disabled'"
                  :loading="state === 'loading'"
                  :data-state="forced(state)"
                  >{{ t('save') }}</AgButton
                >
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <Playground title="AgIconButton" :snippet="iconSnippet">
      <template #controls>
        <SelectControl v-model="icon.variant" :label="t('variant')" :options="ICON_VARIANTS" />
        <SelectControl v-model="icon.size" :label="t('size')" :options="['md', 'sm']" />
        <AgSwitch v-model="icon.toggle" :label="t('toggle')" />
        <AgSwitch v-model="icon.disabled" :label="t('disabled')" />
      </template>
      <AgIconButton
        :label="t('listen')"
        :variant="icon.variant"
        :size="icon.size"
        :pressed="icon.toggle ? pressed : undefined"
        :disabled="icon.disabled"
        @click="pressed = !pressed"
      >
        <Headphones :size="22" :stroke-width="1.75" aria-hidden="true" />
      </AgIconButton>
    </Playground>

    <div class="sc-card">
      <h3 class="sc-card__title">{{ t('stateMatrix') }} · AgIconButton</h3>
      <div class="sc-table-scroll">
        <table class="sc-table sc-matrix">
          <thead>
            <tr>
              <th scope="col">{{ t('variant') }}</th>
              <th v-for="state in STATES" :key="state" scope="col">{{ t(`state_${state}`) }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="variant in ICON_VARIANTS" :key="variant">
              <th scope="row">
                <code dir="ltr">{{ variant }}</code>
              </th>
              <td v-for="state in STATES" :key="state">
                <AgIconButton
                  :label="t('listen')"
                  :variant="variant"
                  :disabled="state === 'disabled'"
                  :loading="state === 'loading'"
                  :data-state="forced(state)"
                >
                  <Headphones :size="22" :stroke-width="1.75" aria-hidden="true" />
                </AgIconButton>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </SectionBlock>
</template>
