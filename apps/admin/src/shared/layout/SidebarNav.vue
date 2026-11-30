<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink } from 'vue-router';
import { useI18n } from 'vue-i18n';
import {
  Bell,
  BookOpen,
  ChartColumn,
  FlaskConical,
  Image,
  LayoutDashboard,
  Megaphone,
  Settings,
  Tags,
  Users,
  X,
} from '@lucide/vue';
import { PhotoImage, assets } from '@amigurumi/ui';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import type { AdminRole } from '@amigurumi/contracts';
import { env } from '../../app/env.ts';

const props = defineProps<{ role: AdminRole | null; closable: boolean }>();
defineEmits<{ close: [] }>();

const { t } = useI18n();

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

const items = computed(() =>
  nav.filter(
    (item) =>
      !('roles' in item) ||
      (props.role !== null && (item.roles as readonly string[]).includes(props.role)),
  ),
);

const isPrototype = env.apiMode === 'mock';
</script>

<template>
  <div class="side">
    <div class="side__head">
      <span class="side__logo">
        <PhotoImage :src="assets.brand.mascot.src" alt="" ratio="1 / 1" />
      </span>
      <div class="side__brand">
        <div class="side__name">{{ t('app.name') }}</div>
        <div class="side__sub">{{ t('adminShell.brand.subtitle') }}</div>
      </div>
      <button
        v-if="closable"
        type="button"
        class="adm-icon-btn"
        :aria-label="t('actions.close')"
        @click="$emit('close')"
      >
        <X :size="iconSizes.default" :stroke-width="ICON_STROKE" />
      </button>
    </div>

    <nav :aria-label="t('adminShell.nav.label')" class="side__nav">
      <RouterLink
        v-for="item in items"
        :key="item.to"
        :to="item.to"
        class="nav-link"
        active-class="is-active"
      >
        <component
          :is="item.icon"
          :size="iconSizes.nav"
          :stroke-width="ICON_STROKE"
          aria-hidden="true"
        />
        <span>{{ t(`adminShell.nav.${item.key}`) }}</span>
      </RouterLink>
    </nav>

    <div v-if="isPrototype" class="side__proto">
      <FlaskConical :size="iconSizes.nav" :stroke-width="ICON_STROKE" aria-hidden="true" />
      <div>
        <strong>{{ t('adminShell.layout.prototype') }}</strong>
        <div>{{ t('adminShell.layout.prototypeNote') }}</div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.side {
  display: flex;
  flex-direction: column;
  gap: 6px;
  block-size: 100%;
}
.side__head {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 2px 6px 16px;
}
.side__logo {
  display: block;
  flex: none;
  inline-size: 40px;
  block-size: 40px;
  border-radius: 12px;
  overflow: hidden;
  background: var(--ag-soft);
}
.side__logo :deep(.ag-photo__img) {
  object-fit: contain;
}
.side__brand {
  flex: 1;
  min-inline-size: 0;
}
.side__name {
  font-family: var(--ag-font-display);
  font-weight: 700;
  font-size: 16px;
  line-height: 1.2;
  color: var(--ag-ink);
}
.side__sub {
  margin-block-start: 3px;
  font-size: 11.5px;
  font-weight: 600;
  color: var(--ag-mut);
}
.side__nav {
  display: grid;
  gap: 6px;
}
.nav-link {
  display: flex;
  align-items: center;
  gap: 12px;
  block-size: 44px;
  padding-inline: 12px;
  border-radius: var(--ag-radius-md);
  color: var(--ag-ink2);
  font-size: 14.5px;
  font-weight: 600;
  text-decoration: none;
}
.nav-link:hover {
  background: var(--ag-sunk);
}
.nav-link.is-active {
  background: var(--ag-soft);
  color: var(--ag-pri-d);
  font-weight: 700;
}
.side__proto {
  display: flex;
  gap: 10px;
  margin-block-start: auto;
  padding: 12px;
  border-radius: 14px;
  background: var(--ag-sunk);
  color: var(--ag-ink2);
  font-size: 12px;
  line-height: 1.45;
}
</style>
