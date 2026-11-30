<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { RouterLink, useRouter } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { useQueryClient } from '@tanstack/vue-query';
import { ChevronDown, LogOut, Settings } from '@lucide/vue';
import { useApiMutation } from '@amigurumi/api-client';
import { AgBadge } from '@amigurumi/ui';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import { useAdminSessionStore } from '../../stores/session.ts';

const { t } = useI18n();
const router = useRouter();
const session = useAdminSessionStore();
const queryClient = useQueryClient();

const open = ref(false);
const root = ref<HTMLElement | null>(null);
const trigger = ref<HTMLButtonElement | null>(null);

const name = computed(() => session.admin?.displayName ?? '');
const initial = computed(() => [...name.value][0]?.toUpperCase() ?? '?');
const role = computed(() => session.role);

const logout = useApiMutation('adminLogout');

async function signOut() {
  open.value = false;
  try {
    await logout.mutateAsync({});
  } catch {
    // The server may already have dropped the session; the browser is signed out either way.
  }
  session.setAdmin(null);
  queryClient.clear();
  await router.replace('/login');
}

function toggle() {
  open.value = !open.value;
}

function onDocumentPointer(event: Event) {
  if (
    open.value &&
    root.value &&
    event.target instanceof Node &&
    !root.value.contains(event.target)
  ) {
    open.value = false;
  }
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && open.value) {
    open.value = false;
    trigger.value?.focus();
  }
}

onMounted(() => {
  document.addEventListener('pointerdown', onDocumentPointer);
  document.addEventListener('keydown', onKeydown);
});
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onDocumentPointer);
  document.removeEventListener('keydown', onKeydown);
});
</script>

<template>
  <div ref="root" class="umenu">
    <button
      ref="trigger"
      type="button"
      class="umenu__trigger"
      aria-haspopup="menu"
      :aria-expanded="open"
      :aria-label="t('adminShell.layout.userMenu')"
      @click="toggle"
    >
      <span class="umenu__avatar" aria-hidden="true">{{ initial }}</span>
      <span class="umenu__who">
        <span class="umenu__name">{{ name }}</span>
        <span v-if="role" class="umenu__role">{{ t(`adminShell.roles.${role}`) }}</span>
      </span>
      <ChevronDown :size="iconSizes.inline" :stroke-width="ICON_STROKE" aria-hidden="true" />
    </button>

    <div v-if="open" class="umenu__panel" role="menu" :aria-label="t('adminShell.layout.userMenu')">
      <div class="umenu__head">
        <div class="umenu__label">{{ t('adminShell.layout.signedInAs') }}</div>
        <div class="umenu__email" dir="ltr">{{ session.admin?.email }}</div>
        <AgBadge v-if="role" tone="primary">{{ t(`adminShell.roles.${role}`) }}</AgBadge>
      </div>
      <RouterLink to="/settings" class="umenu__item" role="menuitem" @click="open = false">
        <Settings :size="iconSizes.inline" :stroke-width="ICON_STROKE" aria-hidden="true" />
        {{ t('adminShell.nav.settings') }}
      </RouterLink>
      <button
        type="button"
        class="umenu__item"
        role="menuitem"
        :disabled="logout.isPending.value"
        @click="signOut"
      >
        <LogOut :size="iconSizes.inline" :stroke-width="ICON_STROKE" aria-hidden="true" />
        {{ t('actions.signOut') }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.umenu {
  position: relative;
}
.umenu__trigger {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 4px;
  padding-inline: 6px 10px;
  border: 0;
  border-radius: var(--ag-radius-pill);
  background: transparent;
  color: var(--ag-ink);
  font: inherit;
  cursor: pointer;
}
.umenu__trigger:hover {
  background: var(--ag-sunk);
}
.umenu__avatar {
  display: grid;
  place-items: center;
  inline-size: 38px;
  block-size: 38px;
  border-radius: 50%;
  background: var(--ag-apr);
  color: var(--ag-apr-t);
  font-weight: 800;
}
.umenu__who {
  display: grid;
  line-height: 1.25;
  text-align: start;
}
.umenu__name {
  font-size: 13.5px;
  font-weight: 800;
}
.umenu__role {
  font-size: 11.5px;
  color: var(--ag-mut);
}
.umenu__panel {
  position: absolute;
  inset-block-start: calc(100% + 6px);
  inset-inline-end: 0;
  z-index: 30;
  inline-size: 240px;
  padding: 6px;
  border: 1px solid var(--ag-line2);
  border-radius: 14px;
  background: var(--ag-surf);
  box-shadow: var(--ag-e2);
}
.umenu__head {
  display: grid;
  gap: 4px;
  justify-items: start;
  padding: 8px 10px 10px;
  border-block-end: 1px solid var(--ag-line);
  margin-block-end: 4px;
}
.umenu__label {
  font-size: 11.5px;
  color: var(--ag-mut);
}
.umenu__email {
  font-size: 13px;
  font-weight: 700;
  word-break: break-all;
}
.umenu__item {
  display: flex;
  align-items: center;
  gap: 10px;
  inline-size: 100%;
  block-size: 40px;
  padding-inline: 10px;
  border: 0;
  border-radius: 9px;
  background: transparent;
  color: var(--ag-ink);
  font: inherit;
  font-size: 13.5px;
  font-weight: 600;
  text-decoration: none;
  text-align: start;
  cursor: pointer;
}
.umenu__item:hover {
  background: var(--ag-sunk);
}
@media (max-width: 599px) {
  .umenu__who,
  .umenu__trigger :deep(svg:last-child) {
    display: none;
  }
}
</style>
