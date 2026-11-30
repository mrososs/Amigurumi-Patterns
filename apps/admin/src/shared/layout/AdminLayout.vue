<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { RouterLink, RouterView, useRoute } from 'vue-router';
import { useI18n } from 'vue-i18n';
import {
  BookOpen,
  ChartColumn,
  Image,
  LayoutDashboard,
  Megaphone,
  Menu,
  Settings,
  Tags,
  Bell,
  Users,
  X,
} from '@lucide/vue';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import { useAdminSessionStore } from '../../stores/session.ts';
import { useAdminPreferencesStore } from '../../stores/preferences.ts';

const { t } = useI18n();
const route = useRoute();
const session = useAdminSessionStore();
const preferences = useAdminPreferencesStore();

const nav = [
  { to: '/overview', icon: LayoutDashboard, key: 'overview' },
  { to: '/patterns', icon: BookOpen, key: 'patterns' },
  { to: '/categories', icon: Tags, key: 'categories' },
  { to: '/media', icon: Image, key: 'media' },
  { to: '/users', icon: Users, key: 'users' },
  { to: '/notifications', icon: Bell, key: 'notifications' },
  { to: '/analytics', icon: ChartColumn, key: 'analytics', roles: ['owner', 'analyst'] },
  { to: '/advertising', icon: Megaphone, key: 'advertising' },
  { to: '/settings', icon: Settings, key: 'settings' },
] as const;

const visible = computed(() =>
  nav.filter(
    (item) =>
      !('roles' in item) ||
      (session.role && (item.roles as readonly string[]).includes(session.role)),
  ),
);

/** Off-canvas navigation below the dashboard breakpoint (1180px). */
const drawer = ref(false);
watch(
  () => route.fullPath,
  () => {
    drawer.value = false;
  },
);
</script>

<template>
  <div class="shell" :class="{ 'shell--open': drawer }">
    <aside class="sidebar" :aria-label="t('adminShell.nav.label')">
      <div class="sidebar__head">
        <img class="sidebar__logo" src="/brand/mascot.png" alt="" width="36" height="36" />
        <span class="sidebar__name">{{ t('app.name') }}</span>
        <button
          class="icon-btn sidebar__close"
          type="button"
          :aria-label="t('actions.close')"
          @click="drawer = false"
        >
          <X :size="iconSizes.default" :stroke-width="ICON_STROKE" />
        </button>
      </div>
      <nav>
        <RouterLink
          v-for="item in visible"
          :key="item.to"
          :to="item.to"
          class="nav-link"
          active-class="is-active"
        >
          <component
            :is="item.icon"
            :size="iconSizes.default"
            :stroke-width="ICON_STROKE"
            aria-hidden="true"
          />
          <span>{{ t(`adminShell.nav.${item.key}`) }}</span>
        </RouterLink>
      </nav>
    </aside>
    <div v-if="drawer" class="scrim" @click="drawer = false" />

    <div class="main">
      <header class="topbar">
        <button
          class="icon-btn topbar__menu"
          type="button"
          :aria-label="t('adminShell.nav.open')"
          @click="drawer = true"
        >
          <Menu :size="iconSizes.default" :stroke-width="ICON_STROKE" />
        </button>
        <h1 class="topbar__title">
          {{ route.meta.titleKey ? t(`adminShell.nav.${route.meta.titleKey}`) : '' }}
        </h1>
        <div class="topbar__actions">
          <button
            class="lang-btn"
            type="button"
            :aria-label="t('language.label')"
            @click="preferences.setLocale(preferences.locale === 'ar' ? 'en' : 'ar')"
          >
            {{ preferences.locale === 'ar' ? 'English' : 'العربية' }}
          </button>
        </div>
      </header>
      <main class="content"><RouterView /></main>
    </div>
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
.sidebar {
  position: sticky;
  inset-block-start: 0;
  block-size: 100dvh;
  padding: var(--ag-space-5) var(--ag-space-4);
  background: var(--ag-surf);
  border-inline-end: 1px solid var(--ag-line);
  display: flex;
  flex-direction: column;
  gap: var(--ag-space-4);
  overflow-y: auto;
}
.sidebar__head {
  display: flex;
  align-items: center;
  gap: var(--ag-space-3);
  padding-inline: var(--ag-space-2);
}
.sidebar__logo {
  border-radius: 50%;
  object-fit: cover;
  background: var(--ag-soft);
}
.sidebar__name {
  font-family: var(--ag-font-display);
  font-weight: 700;
  font-size: 15px;
  flex: 1;
}
.sidebar__close,
.topbar__menu {
  display: none;
}
nav {
  display: grid;
  gap: var(--ag-space-1);
}
.nav-link {
  display: flex;
  align-items: center;
  gap: var(--ag-space-3);
  min-block-size: 44px;
  padding-inline: var(--ag-space-3);
  border-radius: var(--ag-radius-md);
  color: var(--ag-ink2);
  font-weight: 600;
  text-decoration: none;
}
.nav-link:hover {
  background: var(--ag-sunk);
}
.nav-link.is-active {
  background: var(--ag-soft);
  color: var(--ag-pri-d);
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
  gap: var(--ag-space-3);
  min-block-size: 64px;
  padding-inline: var(--ag-space-6);
  background: color-mix(in srgb, var(--ag-bg) 92%, transparent);
  backdrop-filter: blur(6px);
  border-block-end: 1px solid var(--ag-line);
}
.topbar__title {
  flex: 1;
  margin: 0;
  font-family: var(--ag-font-display);
  font-size: var(--ag-h2-size);
}
.lang-btn,
.icon-btn {
  min-block-size: 40px;
  padding-inline: var(--ag-space-3);
  border: 1px solid var(--ag-line2);
  border-radius: var(--ag-radius-pill);
  background: var(--ag-surf);
  color: var(--ag-ink2);
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}
.icon-btn {
  min-inline-size: 40px;
  padding: 0;
  display: inline-grid;
  place-items: center;
}
.content {
  padding: var(--ag-space-6);
  min-inline-size: 0;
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
    transition: transform 200ms;
  }
  [dir='rtl'] .sidebar {
    transform: translateX(100%);
  }
  .shell--open .sidebar {
    transform: none;
  }
  .sidebar__close,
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
    padding: var(--ag-space-4);
  }
}
</style>
