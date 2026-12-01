<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue';
import { IonContent, IonPage } from '@ionic/vue';
import { useRouter } from 'vue-router';
import { assets } from '@amigurumi/ui';
import AssetImage from '../../../shared/components/AssetImage.vue';
import { useLocale } from '../../../shared/components/useLocale.ts';
import { usePreferencesStore } from '../../../stores/preferences.ts';

const SPLASH_MS = 1800;

const { t } = useLocale();
const router = useRouter();
const preferences = usePreferencesStore();

let timer: ReturnType<typeof setTimeout> | undefined;
let left = false;

/** Onboarding for first-time visitors, the home tab for everyone else. */
async function proceed(): Promise<void> {
  if (left) return;
  left = true;
  await router.replace(preferences.onboardingSeen ? '/tabs/home' : '/onboarding/1');
}

onMounted(() => {
  timer = setTimeout(() => void proceed(), SPLASH_MS);
});
onBeforeUnmount(() => {
  if (timer) clearTimeout(timer);
});
</script>

<template>
  <ion-page>
    <ion-content :scroll-y="false">
      <button type="button" class="mb-splash" :aria-label="t('app.name')" @click="proceed">
        <span class="mb-splash__texture" aria-hidden="true">
          <AssetImage :asset="assets.photos.texture" ratio="auto" decorative texture />
        </span>
        <span class="mb-splash__fade" aria-hidden="true" />
        <span class="mb-splash__center">
          <span class="mb-splash__mascot"><AssetImage :asset="assets.brand.mascot" contain /></span>
          <span class="mb-splash__wordmark"
            ><AssetImage :asset="assets.brand.wordmark" contain ratio="3 / 1"
          /></span>
          <span class="mb-splash__tagline">{{ t('onboarding.splash.tagline') }}</span>
        </span>
        <span class="mb-splash__dots" role="status" :aria-label="t('onboarding.splash.loading')">
          <span class="mb-splash__dot" style="animation-delay: 0s" />
          <span class="mb-splash__dot" style="animation-delay: 0.2s" />
          <span class="mb-splash__dot" style="animation-delay: 0.4s" />
        </span>
      </button>
    </ion-content>
  </ion-page>
</template>

<style>
.mb-splash {
  position: absolute;
  inset: 0;
  display: block;
  inline-size: 100%;
  padding: 0;
  border: 0;
  background: var(--ag-bg);
  color: inherit;
  font: inherit;
  cursor: pointer;
}
.mb-splash__texture {
  position: absolute;
  inset-block-start: 0;
  inset-inline: 0;
  block-size: 260px;
  opacity: 0.55;
}
.mb-splash__texture .mb-asset,
.mb-splash__texture .ag-photo {
  block-size: 100%;
}
.mb-splash__fade {
  position: absolute;
  inset: 0;
  background: linear-gradient(180deg, transparent 18%, var(--ag-bg) 52%);
}
.mb-splash__center {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding-block-end: 40px;
}
.mb-splash__mascot {
  display: block;
  inline-size: 178px;
  animation: mb-splash-pop 0.9s cubic-bezier(0.2, 0.8, 0.2, 1) both;
}
.mb-splash__wordmark {
  display: block;
  inline-size: 210px;
  margin-block-start: 22px;
  animation: mb-splash-fade 0.9s 0.35s cubic-bezier(0.2, 0.8, 0.2, 1) both;
}
.mb-splash__tagline {
  display: block;
  margin-block-start: 14px;
  padding-inline: var(--ag-space-6);
  font-size: 14px;
  color: var(--ag-ink2);
  animation: mb-splash-fade 0.9s 0.6s both;
}
.mb-splash__dots {
  position: absolute;
  inset-block-end: 52px;
  inset-inline: 0;
  display: flex;
  justify-content: center;
  gap: 8px;
}
.mb-splash__dot {
  inline-size: 7px;
  block-size: 7px;
  border-radius: 4px;
  background: var(--ag-pri);
  animation: mb-splash-dot 1.2s infinite;
}
@keyframes mb-splash-pop {
  from {
    opacity: 0;
    transform: translateY(14px) scale(0.92);
  }
  to {
    opacity: 1;
    transform: none;
  }
}
@keyframes mb-splash-fade {
  from {
    opacity: 0;
    transform: translateY(8px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}
@keyframes mb-splash-dot {
  0%,
  100% {
    opacity: 0.25;
  }
  50% {
    opacity: 1;
  }
}
@media (prefers-reduced-motion: reduce) {
  .mb-splash__mascot,
  .mb-splash__wordmark,
  .mb-splash__tagline,
  .mb-splash__dot {
    animation: none;
  }
}
</style>
