<script setup lang="ts">
import { useId } from 'vue';

defineProps<{ label: string; description?: string; disabled?: boolean }>();
const model = defineModel<boolean>({ required: true });
const id = useId();
</script>

<template>
  <div class="ed-switch">
    <div class="ed-switch__text">
      <span :id="`${id}-label`" class="ed-switch__label">{{ label }}</span>
      <span v-if="description" :id="`${id}-desc`" class="ed-hint">{{ description }}</span>
    </div>
    <button
      class="ed-switch__btn"
      :class="{ 'is-on': model }"
      type="button"
      role="switch"
      :disabled="disabled"
      :aria-checked="model"
      :aria-labelledby="`${id}-label`"
      :aria-describedby="description ? `${id}-desc` : undefined"
      @click="model = !model"
    >
      <span class="ed-switch__thumb" />
    </button>
  </div>
</template>
