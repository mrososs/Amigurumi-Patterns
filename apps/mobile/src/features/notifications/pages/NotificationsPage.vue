<script setup lang="ts">
import { IonContent, IonPage } from '@ionic/vue';
import { BellOff } from '@lucide/vue';
import { AgSkeleton } from '@amigurumi/ui';
import EmptyState from '../../../shared/components/EmptyState.vue';
import ErrorState from '../../../shared/components/ErrorState.vue';
import OfflineBanner from '../../../shared/components/OfflineBanner.vue';
import PullRefresher from '../../../shared/components/PullRefresher.vue';
import SignInPrompt from '../../../shared/components/SignInPrompt.vue';
import TopBar from '../../../shared/components/TopBar.vue';
import { useLocale } from '../../../shared/components/useLocale.ts';
import { useSessionStore } from '../../../stores/session.ts';
import NotificationItem from '../components/NotificationItem.vue';
import { useNotifications } from '../composables/useNotifications.ts';

const { t } = useLocale();
const session = useSessionStore();
const { query, items, groups, unreadCount, open, readAll, readingAll } = useNotifications();
</script>

<template>
  <ion-page>
    <TopBar :title="t('profile.notifications.title')" fallback="/tabs/home">
      <template #end>
        <button
          type="button"
          class="mb-notifs__readall"
          :disabled="unreadCount === 0 || readingAll"
          data-testid="read-all"
          @click="readAll"
        >
          {{ t('profile.notifications.readAll') }}
        </button>
      </template>
    </TopBar>
    <ion-content>
      <PullRefresher :refresh="() => query.refetch()" />
      <OfflineBanner />

      <SignInPrompt v-if="!session.isSignedIn" />
      <div
        v-else-if="query.isPending.value"
        class="mb-notifs__skeleton"
        role="status"
        :aria-label="t('state.loading')"
      >
        <div v-for="i in 4" :key="i" class="mb-notifs__skel-row">
          <AgSkeleton width="52px" height="52px" radius="12px" />
          <div class="mb-notifs__skel-text">
            <AgSkeleton width="70%" height="14px" />
            <AgSkeleton width="90%" height="12px" />
          </div>
        </div>
      </div>
      <ErrorState
        v-else-if="query.isError.value"
        :error="query.error.value"
        @retry="query.refetch()"
      />
      <EmptyState
        v-else-if="items.length === 0"
        :title="t('profile.notifications.emptyTitle')"
        :body="t('profile.notifications.emptyBody')"
        :icon="BellOff"
      />
      <template v-else>
        <section v-if="groups.today.length > 0">
          <h2 class="mb-notifs__group">{{ t('profile.notifications.today') }}</h2>
          <NotificationItem
            v-for="item in groups.today"
            :key="item.id"
            :notification="item"
            @open="open"
          />
        </section>
        <section v-if="groups.earlier.length > 0">
          <h2 class="mb-notifs__group">{{ t('profile.notifications.earlier') }}</h2>
          <NotificationItem
            v-for="item in groups.earlier"
            :key="item.id"
            :notification="item"
            @open="open"
          />
        </section>
      </template>
    </ion-content>
  </ion-page>
</template>

<style>
.mb-notifs__readall {
  min-block-size: var(--ag-target);
  padding-inline: 8px;
  border: 0;
  background: transparent;
  color: var(--ag-pri-d);
  font: inherit;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
}
.mb-notifs__readall:disabled {
  color: var(--ag-mut);
  cursor: default;
}
.mb-notifs__group {
  margin: 0;
  padding: 16px var(--ag-page-margin) 8px;
  font-size: 12px;
  font-weight: 800;
  letter-spacing: 0.4px;
  color: var(--ag-mut);
}
.mb-notifs__skeleton {
  padding-block-start: var(--ag-space-4);
}
.mb-notifs__skel-row {
  display: flex;
  gap: 12px;
  padding: 12px var(--ag-page-margin);
}
.mb-notifs__skel-text {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 8px;
}
</style>
