<script setup lang="ts">
import { CircleAlert, CircleCheck, Info, X } from '@lucide/vue';
import { computed } from 'vue';

const props = withDefaults(
  defineProps<{
    message: string;
    tone?: 'success' | 'info' | 'error';
    /** Text of the inline action (Undo, Retry). The button is only rendered when set. */
    actionLabel?: string;
    /** Accessible name of the close button. The button is only rendered when set. */
    dismissLabel?: string;
  }>(),
  { tone: 'success', actionLabel: undefined, dismissLabel: undefined },
);

defineEmits<{ action: []; dismiss: [] }>();

const icon = computed(() =>
  props.tone === 'error' ? CircleAlert : props.tone === 'info' ? Info : CircleCheck,
);
</script>

<template>
  <div
    class="ag-toast"
    :class="`ag-toast--${tone}`"
    :role="tone === 'error' ? 'alert' : 'status'"
    :aria-live="tone === 'error' ? 'assertive' : 'polite'"
  >
    <span class="ag-toast__icon" aria-hidden="true">
      <component :is="icon" :size="19" :stroke-width="1.75" />
    </span>
    <span class="ag-toast__message">{{ message }}</span>
    <button v-if="actionLabel" type="button" class="ag-toast__action" @click="$emit('action')">
      {{ actionLabel }}
    </button>
    <button
      v-if="dismissLabel"
      type="button"
      class="ag-toast__dismiss"
      :aria-label="dismissLabel"
      @click="$emit('dismiss')"
    >
      <X :size="16" :stroke-width="1.75" aria-hidden="true" />
    </button>
  </div>
</template>
