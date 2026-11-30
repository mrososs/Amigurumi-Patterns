<script setup lang="ts">
import { ref, watch } from 'vue';

const props = withDefaults(
  defineProps<{
    src: string | null | undefined;
    alt: string;
    /** CSS aspect-ratio, e.g. `4 / 5`. */
    ratio?: string;
    /** CSS object-position, e.g. `50% 30%`, to keep the subject framed. */
    position?: string;
    srcset?: string;
    sizes?: string;
    eager?: boolean;
  }>(),
  { ratio: '4 / 5', position: '50% 50%', srcset: undefined, sizes: undefined, eager: false },
);

const failed = ref(!props.src);
watch(
  () => props.src,
  (value) => {
    failed.value = !value;
  },
);
</script>

<template>
  <div class="ag-photo" :style="{ aspectRatio: ratio }">
    <img
      v-if="!failed && src"
      class="ag-photo__img"
      :src="src"
      :srcset="srcset"
      :sizes="sizes"
      :alt="alt"
      :style="{ objectPosition: position }"
      :loading="eager ? 'eager' : 'lazy'"
      decoding="async"
      @error="failed = true"
    />
    <div v-else class="ag-photo__missing" role="img" :aria-label="alt" />
  </div>
</template>
