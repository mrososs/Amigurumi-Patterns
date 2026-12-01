<script setup lang="ts">
import { Spool } from '@lucide/vue';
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
    /** Extra screen-reader line for the placeholder, e.g. "Photo not available". Never shown visually. */
    missingLabel?: string;
    /** Draw the yarn glyph on the placeholder. Off for background textures, which should only tint. */
    glyph?: boolean;
  }>(),
  {
    ratio: '4 / 5',
    position: '50% 50%',
    srcset: undefined,
    sizes: undefined,
    eager: false,
    missingLabel: undefined,
    glyph: true,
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
    <!--
      A quiet brand tile (soft tint, knit-stitch lattice, one yarn spool), never a "broken image" symbol. The alt
      text and the note stay in the DOM for screen readers; they are visually hidden. An empty alt means the image
      is decorative (the name is shown next to it), so the tile is hidden from assistive tech altogether.
    -->
    <div
      v-else
      class="ag-photo__missing"
      :role="alt ? 'img' : undefined"
      :aria-label="alt || undefined"
      :aria-hidden="alt ? undefined : 'true'"
    >
      <Spool v-if="glyph" class="ag-photo__glyph" :stroke-width="1.5" aria-hidden="true" />
      <span class="ag-photo__label">{{ alt }}</span>
      <span v-if="missingLabel" class="ag-photo__note">{{ missingLabel }}</span>
    </div>
  </div>
</template>
