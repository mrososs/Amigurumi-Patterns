<script setup lang="ts">
import { useId } from 'vue';

defineProps<{ label: string; options: readonly string[] }>();
const model = defineModel<string>({ required: true });
const id = `sc-sel-${useId()}`;
</script>

<template>
  <div class="sc-select">
    <label :for="id">{{ label }}</label>
    <select :id="id" v-model="model">
      <option v-for="option in options" :key="option" :value="option">{{ option }}</option>
    </select>
  </div>
</template>
