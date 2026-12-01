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
/*
 * Bottom navigation. The visible tab row is --ag-bottom-nav (64px, within the 60-72dp target). The system inset (gesture
 * bar or the three buttons) is added ONCE, as bottom padding, so the bar background reaches the screen edge behind it.
 * The height is explicit (never "auto"/min), so a long label or a font-scale change cannot make the bar grow.
 * Tab pages sit above the bar and do not add the bottom inset again (see theme/ionic.css).
 */
ion-tab-bar.ag-tabbar {
  --background: var(--ag-surf);
  --border: 1px solid var(--ag-line);
  /*
   * Ionic forces `box-sizing: content-box !important` on its tab bar, so these numbers are CONTENT sizes: the 1px top
   * border and the bottom padding are added on top. Total = (nav - 1px) + 1px border + inset = nav + inset. (The previous
   * rule gave the bar a min-height of nav + inset AND padded it by the inset again: the inset counted twice, 181dp
   * instead of 112dp with a 48dp three-button bar.)
   */
  block-size: calc(var(--ag-bottom-nav) - 1px);
  min-block-size: 0;
  padding: 0;
  padding-block-end: var(--ag-safe-bottom);
  align-items: stretch;
}
ion-tab-bar.ag-tabbar ion-tab-button {
  --color: var(--ag-mut);
  --color-selected: var(--ag-pri-d);
  --padding-top: 0;
  --padding-bottom: 0;
  /* Ionic pads each tab ~12px a side, which squeezes "Notebook" and breaks it mid-word at 390px. */
  --padding-start: 2px;
  --padding-end: 2px;
  block-size: 100%;
  min-block-size: 0;
  /* Five tabs share the width: let each shrink instead of overflowing. */
  min-inline-size: 0;
  max-inline-size: none;
  gap: 2px;
  font-family: var(--ag-font-ui);
}
.mb-tab__pill {
  display: flex;
  align-items: center;
  justify-content: center;
  inline-size: 56px;
  block-size: 28px;
  border-radius: 14px;
  background: transparent;
  transition: background 120ms;
}
ion-tab-button.tab-selected .mb-tab__pill {
  background: var(--ag-soft);
}
.mb-tab__label {
  display: -webkit-box;
  max-inline-size: 100%;
  overflow: hidden;
  /* at most two lines, and only ever wrapped between words: a label is never cut inside a word */
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow-wrap: normal;
  word-break: keep-all;
  hyphens: none;
  text-align: center;
  line-height: 1.15;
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
