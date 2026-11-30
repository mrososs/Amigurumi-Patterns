<script setup lang="ts">
import { ImageOff } from '@lucide/vue';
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
    /** Second line of the placeholder, e.g. "Photo not available". The alt text is always shown. */
    missingLabel?: string;
  }>(),
  {
    ratio: '4 / 5',
    position: '50% 50%',
    srcset: undefined,
    sizes: undefined,
    eager: false,
    missingLabel: undefined,
  },
);

const emit = defineEmits<{ fail: [] }>();

const failed = ref(!props.src);
watch(
  () => props.src,
  (value) => {
    failed.value = !value;
  },
);

function onError(): void {
  failed.value = true;
  emit('fail');
}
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
      @error="onError"
    />
    <div v-else class="ag-photo__missing" role="img" :aria-label="alt">
      <ImageOff :size="20" :stroke-width="1.75" aria-hidden="true" />
      <span class="ag-photo__label">{{ alt }}</span>
      <span v-if="missingLabel" class="ag-photo__note">{{ missingLabel }}</span>
    </div>
  </div>
</template>
