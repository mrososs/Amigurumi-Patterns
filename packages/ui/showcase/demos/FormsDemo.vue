<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import { Mail } from '@lucide/vue';
import { AgInput, AgSegmented, AgSwitch } from '../../src/index.ts';
import Playground from '../components/Playground.vue';
import SectionBlock from '../components/SectionBlock.vue';
import SelectControl from '../components/SelectControl.vue';
import StateGrid from '../components/StateGrid.vue';
import { forced, type DemoState } from '../demoState.ts';
import { t } from '../i18n.ts';
import { usageSnippet } from '../snippet.ts';

const FIELD_STATES: DemoState[] = ['default', 'hover', 'focus', 'error', 'success', 'disabled'];
const SWITCH_STATES: DemoState[] = ['default', 'selected', 'hover', 'focus', 'disabled'];

const field = reactive<{
  label: string;
  placeholder: string;
  hint: string;
  error: string;
  success: string;
  type: 'text' | 'email' | 'password' | 'search';
  multiline: boolean;
  disabled: boolean;
  required: boolean;
}>({
  label: 'Email',
  placeholder: 'name@example.com',
  hint: '',
  error: '',
  success: '',
  type: 'email',
  multiline: false,
  disabled: false,
  required: false,
});
const value = ref('mariam@');

const fieldSnippet = computed(() =>
  usageSnippet(
    'AgInput',
    {
      label: field.label,
      type: field.type,
      placeholder: field.placeholder,
      hint: field.hint,
      error: field.error,
      success: field.success,
      multiline: field.multiline,
      disabled: field.disabled,
      required: field.required,
    },
    { type: 'text', multiline: false, disabled: false, required: false },
  ),
);

const on = ref(true);
const sw = reactive({ disabled: false, label: 'Reminders' });
const switchSnippet = computed(() =>
  usageSnippet('AgSwitch', { label: sw.label, disabled: sw.disabled }, { disabled: false }),
);

const theme = ref('light');
const seg = reactive<{ size: 'md' | 'lg'; disabledOption: boolean }>({
  size: 'md',
  disabledOption: false,
});
const segOptions = computed(() => [
  { value: 'light', label: t('theme_light') },
  { value: 'dark', label: t('theme_dark') },
  { value: 'sepia', label: t('theme_sepia'), disabled: seg.disabledOption },
]);
const segSnippet = computed(() =>
  usageSnippet('AgSegmented', { label: t('themeLabel'), size: seg.size }, { size: 'md' }),
);
const matrixSeg = [
  { value: 'a', label: 'A' },
  { value: 'b', label: 'B' },
];
</script>

<template>
  <SectionBlock id="comp-forms" :title="t('forms')" :lead="t('formsLead')">
    <Playground title="AgField + AgInput" :snippet="fieldSnippet">
      <template #controls>
        <AgInput v-model="field.label" :label="t('labelText')" />
        <AgInput v-model="field.placeholder" :label="t('placeholder')" />
        <AgInput v-model="field.hint" :label="t('hint')" />
        <AgInput v-model="field.error" :label="t('errorText')" />
        <AgInput v-model="field.success" :label="t('successText')" />
        <SelectControl
          v-model="field.type"
          :label="t('inputType')"
          :options="['text', 'email', 'password', 'search']"
        />
        <AgSwitch v-model="field.multiline" :label="t('multiline')" />
        <AgSwitch v-model="field.disabled" :label="t('disabled')" />
        <AgSwitch v-model="field.required" :label="t('required')" />
      </template>
      <AgInput
        v-model="value"
        :label="field.label"
        :placeholder="field.placeholder"
        :hint="field.hint || undefined"
        :error="field.error || undefined"
        :success="field.success || undefined"
        :type="field.type"
        :multiline="field.multiline"
        :disabled="field.disabled"
        :required="field.required"
      >
        <template #leading><Mail :size="18" :stroke-width="1.75" aria-hidden="true" /></template>
      </AgInput>
    </Playground>

    <div class="sc-card">
      <h3 class="sc-card__title">{{ t('stateMatrix') }} · AgInput</h3>
      <StateGrid :states="FIELD_STATES">
        <template #default="{ state }">
          <AgInput
            :model-value="
              state === 'default' || state === 'hover' || state === 'disabled' ? '' : 'mariam@'
            "
            :label="t('emailLabel')"
            :placeholder="t('emailPlaceholder')"
            :error="state === 'error' ? t('emailError') : undefined"
            :success="state === 'success' ? t('emailOk') : undefined"
            :disabled="state === 'disabled'"
            :data-state="forced(state)"
          />
        </template>
      </StateGrid>
    </div>

    <Playground title="AgSwitch" :snippet="switchSnippet">
      <template #controls>
        <AgInput v-model="sw.label" :label="t('labelText')" />
        <AgSwitch v-model="sw.disabled" :label="t('disabled')" />
      </template>
      <AgSwitch v-model="on" :label="sw.label" :disabled="sw.disabled" />
    </Playground>

    <div class="sc-card">
      <h3 class="sc-card__title">{{ t('stateMatrix') }} · AgSwitch</h3>
      <StateGrid :states="SWITCH_STATES">
        <template #default="{ state }">
          <AgSwitch
            :model-value="state === 'selected'"
            :label="t('reminders')"
            :disabled="state === 'disabled'"
            :data-state="forced(state)"
          />
        </template>
      </StateGrid>
    </div>

    <Playground title="AgSegmented" :snippet="segSnippet">
      <template #controls>
        <SelectControl v-model="seg.size" :label="t('size')" :options="['md', 'lg']" />
        <AgSwitch v-model="seg.disabledOption" :label="t('disableLast')" />
      </template>
      <AgSegmented
        v-model="theme"
        :options="segOptions"
        :label="t('themeLabel')"
        :size="seg.size"
      />
    </Playground>

    <div class="sc-card">
      <h3 class="sc-card__title">{{ t('stateMatrix') }} · AgSegmented</h3>
      <StateGrid :states="['default', 'hover', 'focus', 'disabled']">
        <template #default="{ state }">
          <AgSegmented
            model-value="a"
            :options="matrixSeg.map((o) => ({ ...o, disabled: state === 'disabled' }))"
            :label="t('themeLabel')"
            :data-state="forced(state)"
          />
        </template>
      </StateGrid>
    </div>
  </SectionBlock>
</template>
