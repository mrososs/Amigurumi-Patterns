<script setup lang="ts">
import { computed, type Component } from 'vue';
import { BellRing, CalendarClock, Info, Sparkles } from '@lucide/vue';
import type { Notification } from '@amigurumi/contracts';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import { useLocale } from '../../../shared/components/useLocale.ts';

/** One inbox row: a tinted kind icon, title, body, relative time and an unread dot. Tapping opens it. */
const props = defineProps<{ notification: Notification }>();
const emit = defineEmits<{ open: [notification: Notification] }>();
const { t, relative } = useLocale();

const KINDS: Record<Notification['kind'], { icon: Component; tone: string; label: string }> = {
  'new-pattern': { icon: Sparkles, tone: 'soft', label: 'newPattern' },
  reminder: { icon: CalendarClock, tone: 'sage', label: 'reminder' },
  announcement: { icon: BellRing, tone: 'apricot', label: 'announcement' },
  system: { icon: Info, tone: 'sunk', label: 'system' },
};

const kind = computed(() => KINDS[props.notification.kind]);
const unread = computed(() => props.notification.readAt === null);
</script>

<template>
  <button
    type="button"
    class="mb-notif"
    :class="{ 'is-unread': unread }"
    data-testid="notification-item"
    @click="emit('open', notification)"
  >
    <span class="mb-notif__tile" :class="`mb-notif__tile--${kind.tone}`" aria-hidden="true">
      <component :is="kind.icon" :size="iconSizes.default" :stroke-width="ICON_STROKE" />
    </span>
    <span class="mb-notif__body">
      <span class="mb-sr-only">{{ t(`profile.notifications.kind.${kind.label}`) }}. </span>
      <span class="mb-notif__title">{{ notification.title }}</span>
      <span class="mb-notif__text">{{ notification.body }}</span>
    </span>
    <span class="mb-notif__meta">
      <time :datetime="notification.createdAt">{{ relative(notification.createdAt) }}</time>
      <template v-if="unread">
        <span class="mb-notif__dot" aria-hidden="true" />
        <span class="mb-sr-only">{{ t('profile.notifications.unread') }}</span>
      </template>
    </span>
  </button>
</template>

<style>
.mb-notif {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  inline-size: 100%;
  min-block-size: var(--ag-target);
  padding: 12px var(--ag-page-margin);
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: start;
  cursor: pointer;
}
.mb-notif.is-unread {
  background: var(--ag-soft);
}
.mb-notif__tile {
  display: flex;
  align-items: center;
  justify-content: center;
  inline-size: 52px;
  block-size: 52px;
  flex: none;
  border-radius: var(--ag-radius-md);
  background: var(--ag-sunk);
  color: var(--ag-ink2);
}
.mb-notif__tile--soft {
  background: var(--ag-surf);
  color: var(--ag-pri-d);
  border: 1px solid var(--ag-line);
}
.mb-notif__tile--sage {
  background: var(--ag-sage);
  color: var(--ag-sage-t);
}
.mb-notif__tile--apricot {
  background: var(--ag-apr);
  color: var(--ag-apr-t);
}
.mb-notif__body {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-inline-size: 0;
  gap: 3px;
}
.mb-notif__title {
  font-size: 14.5px;
  font-weight: 700;
  line-height: 1.35;
  color: var(--ag-ink);
}
.mb-notif.is-unread .mb-notif__title {
  font-weight: 800;
}
.mb-notif__text {
  font-size: 13px;
  line-height: 1.45;
  color: var(--ag-ink2);
}
.mb-notif__meta {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
  font-size: 12px;
  color: var(--ag-mut);
  white-space: nowrap;
}
.mb-notif__dot {
  inline-size: 9px;
  block-size: 9px;
  border-radius: 50%;
  background: var(--ag-pri);
}
</style>
