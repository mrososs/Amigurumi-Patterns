<script setup lang="ts">
import AgField from './AgField.vue';

defineOptions({ inheritAttrs: false });

withDefaults(
  defineProps<{
    label: string;
    hint?: string;
    error?: string;
    success?: string;
    type?: 'text' | 'email' | 'password' | 'search' | 'tel' | 'url' | 'number';
    placeholder?: string;
    name?: string;
    autocomplete?: string;
    inputmode?: 'text' | 'numeric' | 'decimal' | 'email' | 'tel' | 'url' | 'search';
    disabled?: boolean;
    readonly?: boolean;
    required?: boolean;
    /** Renders a <textarea>. */
    multiline?: boolean;
    rows?: number;
  }>(),
  {
    hint: undefined,
    error: undefined,
    success: undefined,
    type: 'text',
    placeholder: undefined,
    name: undefined,
    autocomplete: undefined,
    inputmode: undefined,
    disabled: false,
    readonly: false,
    required: false,
    multiline: false,
    rows: 3,
  },
);

const model = defineModel<string>({ default: '' });
</script>

<template>
  <AgField
    v-bind="$attrs"
    :label="label"
    :hint="hint"
    :error="error"
    :success="success"
    :required="required"
  >
    <template #default="{ field }">
      <div
        class="ag-control"
        :class="{ 'is-disabled': disabled, 'ag-control--multiline': multiline }"
      >
        <slot name="leading" />
        <textarea
          v-if="multiline"
          :id="field.id"
          v-model="model"
          class="ag-input"
          :rows="rows"
          :name="name"
          :placeholder="placeholder"
          :disabled="disabled"
          :readonly="readonly"
          :required="required"
          :aria-invalid="field.invalid || undefined"
          :aria-describedby="field.describedBy"
        />
        <input
          v-else
          :id="field.id"
          v-model="model"
          class="ag-input"
          :type="type"
          :name="name"
          :placeholder="placeholder"
          :autocomplete="autocomplete"
          :inputmode="inputmode"
          :disabled="disabled"
          :readonly="readonly"
          :required="required"
          :aria-invalid="field.invalid || undefined"
          :aria-describedby="field.describedBy"
        />
      </div>
    </template>
  </AgField>
</template>
