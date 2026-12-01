<script setup lang="ts">
import { Headphones } from '@lucide/vue';
import { assets } from '@amigurumi/ui';
import { ICON_STROKE } from '@amigurumi/design-tokens';
import AssetImage from '../../../shared/components/AssetImage.vue';
import { useLocale } from '../../../shared/components/useLocale.ts';
import type { OnboardingStep, StepScene } from '../composables/useOnboarding.ts';

/**
 * The pastel panel of an onboarding step: knitted texture, three circular photographs and one cut-out
 * character. Step 2 adds a voice-reader pill, step 3 a sticky note (both purely illustrative).
 */
defineProps<{ scene: StepScene; step: OnboardingStep }>();
const { t } = useLocale();

const BAR_HEIGHTS = [8, 16, 11, 20, 9, 14];
</script>

<template>
  <div class="mb-ob-scene" :class="`mb-ob-scene--${scene.tone}`" data-testid="onboarding-scene">
    <div class="mb-ob-scene__texture" aria-hidden="true">
      <AssetImage :asset="assets.photos.texture" ratio="auto" decorative texture />
    </div>

    <div
      v-for="(circle, index) in scene.circles"
      :key="index"
      class="mb-ob-scene__circle"
      :style="{
        inlineSize: `${circle.size}px`,
        blockSize: `${circle.size}px`,
        insetBlockStart: `${circle.top}%`,
        [circle.side === 'start' ? 'insetInlineStart' : 'insetInlineEnd']: `${circle.offset}px`,
      }"
    >
      <AssetImage :asset="circle.asset" decorative />
    </div>

    <div
      class="mb-ob-scene__cutout"
      :style="{ blockSize: `${scene.cutoutHeight}%`, insetBlockEnd: `${scene.cutoutLift}px` }"
    >
      <AssetImage :asset="scene.cutout" contain ratio="auto" decorative />
    </div>

    <div
      v-if="step === 2"
      class="mb-ob-scene__voice"
      role="img"
      :aria-label="t('onboarding.steps.two.voiceLabel')"
    >
      <Headphones :size="19" :stroke-width="ICON_STROKE" aria-hidden="true" />
      <span
        v-for="(h, i) in BAR_HEIGHTS"
        :key="i"
        class="mb-ob-scene__bar"
        :style="{ blockSize: `${h}px` }"
      />
    </div>

    <p v-if="step === 3" class="mb-ob-scene__note">{{ t('onboarding.steps.three.stickyNote') }}</p>

    <slot />
  </div>
</template>

<style>
.mb-ob-scene {
  position: relative;
  flex: 1 1 0;
  min-block-size: 260px;
  overflow: hidden;
  border-radius: 0 0 140px 140px;
  background: var(--ag-soft);
}
.mb-ob-scene--apricot {
  background: var(--ag-apr);
}
.mb-ob-scene--sage {
  background: var(--ag-sage);
}
.mb-ob-scene__texture {
  position: absolute;
  inset: 0;
  opacity: 0.35;
}
.mb-ob-scene__texture .mb-asset,
.mb-ob-scene__texture .ag-photo {
  block-size: 100%;
}
.mb-ob-scene__circle {
  position: absolute;
  overflow: hidden;
  border: 3px solid var(--ag-surf);
  border-radius: 50%;
  background: var(--ag-sunk);
  box-sizing: border-box;
}
.mb-ob-scene__circle .mb-asset,
.mb-ob-scene__circle .ag-photo {
  block-size: 100%;
}
.mb-ob-scene__cutout {
  position: absolute;
  inset-inline: 0;
  display: flex;
  justify-content: center;
  pointer-events: none;
}
.mb-ob-scene__cutout .mb-asset {
  inline-size: auto;
  block-size: 100%;
  aspect-ratio: 3 / 4;
}
.mb-ob-scene__cutout .ag-photo {
  block-size: 100%;
}
.mb-ob-scene__voice {
  position: absolute;
  inset-inline-end: 30px;
  inset-block-start: 61%;
  display: flex;
  align-items: center;
  gap: 4px;
  block-size: 44px;
  padding-inline: 14px;
  border: 1px solid var(--ag-line);
  border-radius: 22px;
  background: var(--ag-surf);
  color: var(--ag-pri-d);
}
.mb-ob-scene__voice svg {
  margin-inline-end: 4px;
}
.mb-ob-scene__bar {
  inline-size: 3px;
  border-radius: 2px;
  background: var(--ag-pri);
}
.mb-ob-scene__note {
  position: absolute;
  inset-inline-end: 26px;
  inset-block-start: 63%;
  inline-size: 136px;
  margin: 0;
  padding: 12px 14px;
  box-sizing: border-box;
  border-radius: 6px 6px 14px 6px;
  background: var(--ag-hl-yellow);
  color: var(--ag-ink);
  font-size: 12.5px;
  line-height: 1.45;
  transform: rotate(3deg);
  box-shadow: var(--ag-e2);
}
@media (prefers-reduced-motion: reduce) {
  .mb-ob-scene__note {
    transform: none;
  }
}
</style>
