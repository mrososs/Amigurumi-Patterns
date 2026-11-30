<script setup lang="ts">
import {
  IonIcon,
  IonLabel,
  IonPage,
  IonRouterOutlet,
  IonTabBar,
  IonTabButton,
  IonTabs,
} from '@ionic/vue';
import { Compass, House, LibraryBig, UserRound } from '@lucide/vue';
import { useI18n } from 'vue-i18n';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';

const { t } = useI18n();

const tabs = [
  { tab: 'home', href: '/tabs/home', icon: House, label: 'tabs.home' },
  { tab: 'explore', href: '/tabs/explore', icon: Compass, label: 'tabs.explore' },
  { tab: 'library', href: '/tabs/library', icon: LibraryBig, label: 'tabs.library' },
  { tab: 'profile', href: '/tabs/profile', icon: UserRound, label: 'tabs.profile' },
] as const;
</script>

<template>
  <ion-page>
    <ion-tabs>
      <ion-router-outlet />
      <ion-tab-bar slot="bottom" class="ag-tabbar">
        <ion-tab-button v-for="item in tabs" :key="item.tab" :tab="item.tab" :href="item.href">
          <ion-icon aria-hidden="true">
            <component :is="item.icon" :size="iconSizes.nav" :stroke-width="ICON_STROKE" />
          </ion-icon>
          <ion-label>{{ t(item.label) }}</ion-label>
        </ion-tab-button>
      </ion-tab-bar>
    </ion-tabs>
  </ion-page>
</template>
