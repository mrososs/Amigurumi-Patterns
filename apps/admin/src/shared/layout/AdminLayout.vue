<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { RouterView, useRoute } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { Languages, Menu } from '@lucide/vue';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import { useAdminSessionStore } from '../../stores/session.ts';
import { useAdminPreferencesStore } from '../../stores/preferences.ts';
import { useFocusTrap } from '../composables/useFocusTrap.ts';
import { useMediaQuery } from '../composables/useMediaQuery.ts';
import SidebarNav from './SidebarNav.vue';
import UserMenu from './UserMenu.vue';
import ToastHost from '../ui/ToastHost.vue';

const { t } = useI18n();
const route = useRoute();
const session = useAdminSessionStore();
const preferences = useAdminPreferencesStore();

/** Off-canvas navigation below the dashboard breakpoint (1180px). */
const wide = useMediaQuery('(min-width: 1180px)');
const drawer = ref(false);
const sidebar = ref<HTMLElement | null>(null);
const trapped = computed(() => drawer.value && !wide.value);
useFocusTrap(sidebar, trapped, {
  onEscape: () => {
    drawer.value = false;
  },
});
watch(
  () => route.fullPath,
  () => {
    drawer.value = false;
  },
);
watch(wide, (isWide) => {
  if (isWide) drawer.value = false;
});

const crumb = computed(() =>
  route.meta.titleKey ? t(`adminShell.nav.${route.meta.titleKey}`) : '',
);
const nextLocale = computed(() => (preferences.locale === 'ar' ? 'en' : 'ar'));
</script>

<template>
  <div class="shell" :class="{ 'shell--open': drawer }">
    <a class="skip" href="#main">{{ t('adminShell.layout.skip') }}</a>

    <aside ref="sidebar" class="sidebar" :class="{ 'is-open': drawer }" tabindex="-1">
      <SidebarNav :role="session.role" :closable="!wide" @close="drawer = false" />
    </aside>
    <div v-if="drawer && !wide" class="scrim" @click="drawer = false" />

    <div class="main">
      <header class="topbar">
        <button
          type="button"
          class="adm-icon-btn topbar__menu"
          :aria-label="t('adminShell.nav.open')"
          :aria-expanded="drawer"
          @click="drawer = true"
        >
          <Menu :size="iconSizes.default" :stroke-width="ICON_STROKE" />
        </button>
        <span class="topbar__crumb">{{ crumb }}</span>
        <span class="topbar__spacer" />
        <button
          type="button"
          class="lang-btn"
          :aria-label="t('adminShell.layout.switchLanguage')"
          :lang="nextLocale"
          @click="preferences.setLocale(nextLocale)"
        >
          <Languages :size="iconSizes.inline + 1" :stroke-width="ICON_STROKE" aria-hidden="true" />
          {{ t(`language.${nextLocale}`) }}
        </button>
        <UserMenu />
      </header>
      <main id="main" class="content" tabindex="-1"><RouterView /></main>
    </div>
    <ToastHost />
  </div>
</template>

<style scoped>
.shell {
  display: grid;
  grid-template-columns: var(--ag-sidebar) minmax(0, 1fr);
  min-block-size: 100dvh;
  background: var(--ag-bg);
  color: var(--ag-ink);
  font-family: var(--ag-font-ui);
}
.skip {
  position: absolute;
  inset-inline-start: var(--ag-space-3);
  inset-block-start: -64px;
  z-index: 100;
  padding: 10px 14px;
  border-radius: var(--ag-radius-md);
  background: var(--ag-ink);
  color: var(--ag-bg);
  font-weight: 700;
}
.skip:focus {
  inset-block-start: var(--ag-space-3);
}
.sidebar {
  position: sticky;
  inset-block-start: 0;
  block-size: 100dvh;
  padding: 18px 14px;
  background: var(--ag-surf);
  border-inline-end: 1px solid var(--ag-line);
  overflow-y: auto;
}
.sidebar:focus {
  outline: none;
}
.main {
  min-inline-size: 0;
  display: flex;
  flex-direction: column;
}
.topbar {
  position: sticky;
  inset-block-start: 0;
  z-index: 5;
  display: flex;
  align-items: center;
  gap: 14px;
  block-size: 64px;
  padding-inline: 28px;
  background: var(--ag-surf);
  border-block-end: 1px solid var(--ag-line);
}
.topbar__crumb {
  font-family: var(--ag-font-display);
  font-weight: 800;
  font-size: 18px;
  color: var(--ag-ink);
}
.topbar__spacer {
  flex: 1;
}
.topbar__menu {
  display: none;
}
.lang-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  block-size: 40px;
  padding-inline: 12px;
  border: 1px solid var(--ag-line2);
  border-radius: var(--ag-radius-pill);
  background: transparent;
  color: var(--ag-ink2);
  font: inherit;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
}
.lang-btn:hover {
  background: var(--ag-sunk);
}
.content {
  padding: 26px 32px 40px;
  min-inline-size: 0;
}
.content:focus {
  outline: none;
}

@media (max-width: 1179px) {
  .shell {
    grid-template-columns: minmax(0, 1fr);
  }
  .sidebar {
    position: fixed;
    inset-block: 0;
    inset-inline-start: 0;
    z-index: 20;
    inline-size: min(var(--ag-sidebar), 86vw);
    transform: translateX(-100%);
    visibility: hidden;
    transition:
      transform 200ms,
      visibility 0s linear 200ms;
  }
  [dir='rtl'] .sidebar {
    transform: translateX(100%);
  }
  .sidebar.is-open {
    transform: none;
    visibility: visible;
    transition:
      transform 200ms,
      visibility 0s;
  }
  .topbar__menu {
    display: inline-grid;
  }
  .scrim {
    position: fixed;
    inset: 0;
    z-index: 10;
    background: rgba(43, 31, 30, 0.4);
  }
  .topbar {
    padding-inline: var(--ag-space-4);
  }
  .content {
    padding: var(--ag-space-4) var(--ag-space-4) var(--ag-space-8);
  }
}
@media (max-width: 599px) {
  .lang-btn {
    padding-inline: 10px;
  }
}
</style>
