<script setup lang="ts">
import { computed, useId } from 'vue';

/**
 * Label, hint and error around any control. The control receives `field` (id, aria-describedby, invalid)
 * through the default slot so the label is a real <label for> and messages are announced with the control.
 */
const props = withDefaults(
  defineProps<{
    label: string;
    hint?: string;
    error?: string;
    success?: string;
    required?: boolean;
    /** Override the generated control id. */
    controlId?: string;
  }>(),
  { hint: undefined, error: undefined, success: undefined, required: false, controlId: undefined },
);

const uid = useId();
const id = computed(() => props.controlId ?? `ag-field-${uid}`);
const messageId = computed(() => `${id.value}-msg`);
const message = computed(() => props.error ?? props.success ?? props.hint);
const field = computed(() => ({
  id: id.value,
  describedBy: message.value ? messageId.value : undefined,
  invalid: Boolean(props.error),
}));
</script>

<template>
  <div class="ag-field" :class="{ 'is-invalid': Boolean(error), 'is-valid': !error && success }">
    <label class="ag-field__label" :for="id">
      {{ label }}<span v-if="required" class="ag-field__required" aria-hidden="true"> *</span>
    </label>
    <slot :field="field" />
    <p
      v-if="message"
      :id="messageId"
      class="ag-field__msg"
      :class="{ 'ag-field__msg--error': error, 'ag-field__msg--success': !error && success }"
      :role="error ? 'alert' : undefined"
    >
      {{ message }}
    </p>
  </div>
</template>
