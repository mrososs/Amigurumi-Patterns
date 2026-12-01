<script setup lang="ts">
import { IonContent, IonPage } from '@ionic/vue';
import { assets } from '@amigurumi/ui';
import AssetImage from '../../../shared/components/AssetImage.vue';
import TopBar from '../../../shared/components/TopBar.vue';

/** Shared frame of the five account screens: back button, mascot, title, subtitle, content, footer. */
defineProps<{ title: string; subtitle?: string; fallback?: string }>();
</script>

<template>
  <ion-page>
    <TopBar :fallback="fallback ?? '/onboarding/3'" />
    <ion-content>
      <div class="mb-auth">
        <header class="mb-auth__head">
          <div class="mb-auth__mascot">
            <AssetImage :asset="assets.brand.mascot" contain decorative />
          </div>
          <h1 class="mb-auth__title">{{ title }}</h1>
          <p v-if="subtitle" class="mb-auth__subtitle">{{ subtitle }}</p>
        </header>
        <div class="mb-auth__body"><slot /></div>
        <footer v-if="$slots.footer" class="mb-auth__footer"><slot name="footer" /></footer>
      </div>
    </ion-content>
  </ion-page>
</template>

<style>
.mb-auth {
  display: flex;
  flex-direction: column;
  gap: var(--ag-space-5);
  box-sizing: border-box;
  min-block-size: 100%;
  padding: 4px var(--ag-space-6) var(--ag-space-6);
}
.mb-auth__mascot {
  inline-size: 64px;
  margin-block-end: 10px;
}
.mb-auth__title {
  margin: 0;
  font-family: var(--ag-font-display);
  font-size: var(--ag-h1-size);
  font-weight: var(--ag-h1-weight);
  line-height: var(--ag-h1-lh);
  color: var(--ag-ink);
}
.mb-auth__subtitle {
  margin: 8px 0 0;
  font-size: 15px;
  line-height: 1.55;
  color: var(--ag-ink2);
}
.mb-auth__body {
  display: flex;
  flex-direction: column;
  gap: var(--ag-space-5);
}
.mb-auth__footer {
  margin-block-start: auto;
  padding-block-start: var(--ag-space-4);
  text-align: center;
  font-size: 14px;
  color: var(--ag-ink2);
}
.mb-auth__link {
  font-weight: 800;
  color: var(--ag-pri-d);
  text-decoration: none;
}
</style>
