<script setup lang="ts">
import { IonButtons, IonHeader, IonTitle, IonToolbar } from '@ionic/vue';
import { ArrowLeft } from '@lucide/vue';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import { useBack } from './useBack.ts';
import { useLocale } from './useLocale.ts';

/** Screen header: 56px, back button (mirrored in RTL), centred title, optional action at the end. */
const props = withDefaults(
  defineProps<{ title?: string; showBack?: boolean; fallback?: string }>(),
  { title: '', showBack: true, fallback: '/tabs/home' },
);
const { t } = useLocale();
const goBack = useBack(props.fallback);
</script>

<template>
  <ion-header class="ion-no-border mb-topbar">
    <ion-toolbar class="mb-topbar__bar">
      <ion-buttons v-if="showBack" slot="start">
        <button
          type="button"
          class="mb-icon-btn"
          :aria-label="t('actions.back')"
          data-testid="topbar-back"
          @click="goBack"
        >
          <ArrowLeft
            class="mb-flip"
            :size="iconSizes.default"
            :stroke-width="ICON_STROKE"
            aria-hidden="true"
          />
        </button>
      </ion-buttons>
      <ion-title v-if="title" class="mb-topbar__title">{{ title }}</ion-title>
      <ion-buttons slot="end"><slot name="end" /></ion-buttons>
    </ion-toolbar>
  </ion-header>
</template>

<style>
.mb-topbar__bar {
  --background: var(--ag-bg);
  --color: var(--ag-ink);
  --min-height: 56px;
  --padding-start: var(--ag-space-2);
  --padding-end: var(--ag-space-2);
  --border-width: 0;
}
.mb-topbar__title {
  font-family: var(--ag-font-display);
  font-size: var(--ag-title-size);
  font-weight: 600;
  text-align: center;
  padding-inline: 0;
}
</style>
