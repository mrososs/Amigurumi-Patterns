<script setup lang="ts">
/** Phone-shaped bezel. The screen is exactly `width` x `height` CSS pixels, like the device it stands for. */
withDefaults(defineProps<{ width?: number; height?: number; label: string }>(), {
  width: 390,
  height: 780,
});
</script>

<template>
  <div class="ed-phone" role="group" :aria-label="label">
    <div class="ed-phone__screen" :style="{ inlineSize: `${width}px`, blockSize: `${height}px` }">
      <slot />
    </div>
  </div>
</template>
