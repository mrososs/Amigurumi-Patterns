<script setup lang="ts">
import { computed, ref, useId, type Component } from 'vue';
import { IonInput } from '@ionic/vue';
import { Eye, EyeOff } from '@lucide/vue';
import { ICON_STROKE } from '@amigurumi/design-tokens';
import { useLocale } from './useLocale.ts';

/**
 * Labelled outline field (48px, 12px radius) on `ion-input`, with a leading icon, an inline error and an
 * optional show/hide toggle for passwords.
 */
const model = defineModel<string>({ required: true });
const props = withDefaults(
  defineProps<{
    label: string;
    icon: Component;
    type?: 'text' | 'email' | 'password';
    placeholder?: string;
    error?: string;
    hint?: string;
    success?: string;
    readonly?: boolean;
    autocomplete?: 'off' | 'email' | 'name' | 'username' | 'new-password' | 'current-password';
    name?: string;
  }>(),
  {
    type: 'text',
    placeholder: '',
    error: '',
    hint: '',
    success: '',
    readonly: false,
    autocomplete: 'off',
    name: undefined,
  },
);

const { t } = useLocale();
const id = useId();
const revealed = ref(false);
const inputType = computed(() =>
  props.type === 'password' && revealed.value ? 'text' : props.type,
);
const messageId = `${id}-message`;
const message = computed(() => props.error || props.success || props.hint);
</script>

<template>
  <div
    class="mb-field"
    :class="{ 'has-error': !!error, 'is-valid': !!success && !error, 'is-readonly': readonly }"
  >
    <label class="mb-field__label" :for="id">{{ label }}</label>
    <div class="mb-field__box">
      <component
        :is="icon"
        class="mb-field__icon"
        :size="19"
        :stroke-width="ICON_STROKE"
        aria-hidden="true"
      />
      <ion-input
        :id="id"
        v-model="model"
        class="mb-field__input"
        :type="inputType"
        :name="name"
        :placeholder="placeholder"
        :readonly="readonly"
        :autocomplete="autocomplete"
        :aria-label="label"
        :aria-invalid="error ? 'true' : undefined"
        :aria-describedby="message ? messageId : undefined"
        autocapitalize="off"
        :spellcheck="false"
      />
      <button
        v-if="type === 'password'"
        type="button"
        class="mb-field__toggle"
        :aria-label="revealed ? t('auth.fields.hide') : t('auth.fields.show')"
        :aria-pressed="revealed"
        @click="revealed = !revealed"
      >
        <component
          :is="revealed ? EyeOff : Eye"
          :size="19"
          :stroke-width="ICON_STROKE"
          aria-hidden="true"
        />
      </button>
    </div>
    <p v-if="message" :id="messageId" class="mb-field__message" :role="error ? 'alert' : undefined">
      {{ message }}
    </p>
  </div>
</template>

<style>
.mb-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  inline-size: 100%;
}
.mb-field__label {
  font-size: 13px;
  font-weight: 700;
  color: var(--ag-ink2);
}
.mb-field__box {
  display: flex;
  align-items: center;
  gap: 10px;
  min-block-size: var(--ag-target);
  padding-inline: 14px;
  border: 1.5px solid var(--ag-line2);
  border-radius: var(--ag-radius-md);
  background: var(--ag-surf);
  transition:
    border-color 120ms,
    box-shadow 120ms;
}
.mb-field__box:focus-within {
  border-color: var(--ag-pri);
  box-shadow: 0 0 0 3px var(--ag-soft);
}
.mb-field.has-error .mb-field__box {
  border-color: var(--ag-error);
}
.mb-field.is-valid .mb-field__box {
  border-color: var(--ag-success);
}
.mb-field.is-readonly .mb-field__box {
  border-color: var(--ag-line);
  background: var(--ag-sunk);
}
.mb-field__icon {
  flex: none;
  color: var(--ag-mut);
}
.mb-field__input {
  --padding-start: 0;
  --padding-end: 0;
  --padding-top: 0;
  --padding-bottom: 0;
  --color: var(--ag-ink);
  --placeholder-color: var(--ag-mut);
  --placeholder-opacity: 1;
  flex: 1;
  min-inline-size: 0;
  min-block-size: 44px;
  font-size: 15px;
}
.mb-field__input :focus-visible {
  outline: none;
}
.mb-field__toggle {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  inline-size: 36px;
  block-size: 36px;
  margin-inline-end: -8px;
  padding: 0;
  border: 0;
  border-radius: 18px;
  background: transparent;
  color: var(--ag-mut);
  cursor: pointer;
  flex: none;
}
.mb-field__message {
  margin: 0;
  font-size: 12px;
  color: var(--ag-mut);
}
.mb-field.has-error .mb-field__message {
  color: var(--ag-error);
  font-weight: 600;
}
.mb-field.is-valid .mb-field__message {
  color: var(--ag-success);
}
</style>
