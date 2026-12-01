<script setup lang="ts">
import { IonLabel, IonPage, IonRouterOutlet, IonTabBar, IonTabButton, IonTabs } from '@ionic/vue';
import { Compass, House, LibraryBig, NotebookPen, UserRound } from '@lucide/vue';
import { useI18n } from 'vue-i18n';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';

const { t } = useI18n();

const tabs = [
  { tab: 'home', href: '/tabs/home', icon: House, label: 'tabs.home' },
  { tab: 'explore', href: '/tabs/explore', icon: Compass, label: 'tabs.explore' },
  { tab: 'library', href: '/tabs/library', icon: LibraryBig, label: 'tabs.library' },
  { tab: 'notes', href: '/tabs/notes', icon: NotebookPen, label: 'tabs.notes' },
  { tab: 'profile', href: '/tabs/profile', icon: UserRound, label: 'tabs.profile' },
] as const;
</script>

<template>
  <ion-page>
    <ion-tabs>
      <ion-router-outlet />
      <ion-tab-bar slot="bottom" class="ag-tabbar" :aria-label="t('app.name')">
        <ion-tab-button v-for="item in tabs" :key="item.tab" :tab="item.tab" :href="item.href">
          <span class="mb-tab__pill">
            <component
              :is="item.icon"
              :size="iconSizes.nav"
              :stroke-width="ICON_STROKE"
              aria-hidden="true"
            />
          </span>
          <ion-label class="mb-tab__label">{{ t(item.label) }}</ion-label>
        </ion-tab-button>
      </ion-tab-bar>
    </ion-tabs>
  </ion-page>
</template>

<style>
/* Bottom navigation: 72px plus the gesture-bar inset, a soft pill behind the active icon. */
ion-tab-bar.ag-tabbar {
  --background: var(--ag-surf);
  --border: 1px solid var(--ag-line);
  box-sizing: border-box;
  block-size: auto;
  min-block-size: calc(var(--ag-bottom-nav) + var(--ag-safe-bottom));
  padding: 4px 2px calc(8px + var(--ag-safe-bottom));
}
ion-tab-bar.ag-tabbar ion-tab-button {
  --color: var(--ag-mut);
  --color-selected: var(--ag-pri-d);
  --padding-top: 0;
  --padding-bottom: 0;
  /* Ionic pads each tab ~12px a side, which squeezes "Notebook" and breaks it mid-word at 390px. */
  --padding-start: 2px;
  --padding-end: 2px;
  min-block-size: 56px;
  /* Five tabs share the width: let each shrink instead of overflowing, and let a long label wrap (never truncate). */
  min-inline-size: 0;
  max-inline-size: none;
  gap: 3px;
  font-family: var(--ag-font-ui);
}
.mb-tab__pill {
  display: flex;
  align-items: center;
  justify-content: center;
  inline-size: 52px;
  block-size: 30px;
  border-radius: 15px;
  background: transparent;
  transition: background 120ms;
}
ion-tab-button.tab-selected .mb-tab__pill {
  background: var(--ag-soft);
}
.mb-tab__label {
  max-inline-size: 100%;
  overflow: visible;
  text-overflow: clip;
  white-space: normal;
  /* wrap between words only: a label may take two lines but is never cut inside a word */
  overflow-wrap: normal;
  word-break: keep-all;
  hyphens: none;
  text-align: center;
  line-height: 1.2;
  font-size: 11px;
  font-weight: 600;
}
@media (max-width: 380px) {
  .mb-tab__label {
    font-size: 10.5px;
  }
  .mb-tab__pill {
    inline-size: 48px;
  }
}
ion-tab-button.tab-selected .mb-tab__label {
  font-weight: 700;
}
</style>
