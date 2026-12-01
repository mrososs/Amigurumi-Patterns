<script setup lang="ts">
import { ref } from 'vue';
import { IonContent, IonPage } from '@ionic/vue';
import {
  Bell,
  CalendarClock,
  Info,
  Languages,
  LogOut,
  Mail,
  Settings,
  StickyNote,
} from '@lucide/vue';
import { AgSkeleton } from '@amigurumi/ui';
import ErrorState from '../../../shared/components/ErrorState.vue';
import ListGroup from '../../../shared/components/ListGroup.vue';
import ListRow from '../../../shared/components/ListRow.vue';
import OfflineBanner from '../../../shared/components/OfflineBanner.vue';
import PullRefresher from '../../../shared/components/PullRefresher.vue';
import SignInPrompt from '../../../shared/components/SignInPrompt.vue';
import VerifyEmailBanner from '../../../shared/components/VerifyEmailBanner.vue';
import { useLocale } from '../../../shared/components/useLocale.ts';
import { useToast } from '../../../shared/components/useToast.ts';
import { usePreferencesStore } from '../../../stores/preferences.ts';
import LanguageSheet from '../components/LanguageSheet.vue';
import ProfileHeader from '../components/ProfileHeader.vue';
import StatsCard from '../components/StatsCard.vue';
import { useAccountActions } from '../composables/useAccountActions.ts';
import { useAvatar } from '../composables/useAvatar.ts';
import { useProfile } from '../composables/useProfile.ts';

const { t } = useLocale();
const toast = useToast();
const preferences = usePreferencesStore();
const { me, user, stats, refresh } = useProfile();
const { signOut } = useAccountActions();
const avatar = useAvatar();

const languageOpen = ref(false);

function placeholder(): void {
  toast(t('profile.placeholderPage'));
}
</script>

<template>
  <ion-page>
    <ion-content>
      <PullRefresher :refresh="refresh" />
      <h1 class="mb-profile__title">{{ t('profile.title') }}</h1>
      <OfflineBanner />

      <template v-if="user">
        <ProfileHeader :user="user" :avatar-url="avatar.url.value" />
        <VerifyEmailBanner />
        <StatsCard v-bind="stats" />

        <div class="mb-profile__groups">
          <ListGroup>
            <ListRow
              :icon="StickyNote"
              :label="t('profile.rows.notes')"
              to="/library/notes"
              chevron
            />
            <ListRow
              :icon="CalendarClock"
              :label="t('profile.rows.reminders')"
              to="/reminders"
              chevron
            />
            <ListRow
              :icon="Bell"
              :label="t('profile.rows.notifications')"
              to="/notifications"
              chevron
            />
          </ListGroup>
          <ListGroup>
            <ListRow :icon="Settings" :label="t('profile.rows.settings')" to="/settings" chevron />
            <ListRow
              :icon="Languages"
              :label="t('profile.rows.language')"
              :value="t(`language.${preferences.locale}`)"
              @select="languageOpen = true"
            />
            <ListRow
              :icon="Mail"
              :label="t('profile.rows.contact')"
              chevron
              @select="placeholder"
            />
            <ListRow :icon="Info" :label="t('profile.rows.about')" chevron @select="placeholder" />
          </ListGroup>
          <ListGroup>
            <ListRow
              :icon="LogOut"
              :label="t('profile.rows.signOut')"
              data-testid="sign-out"
              @select="signOut"
            />
          </ListGroup>
        </div>
        <ErrorState
          v-if="me.isError.value && !me.isLoading.value"
          :error="me.error.value"
          @retry="refresh"
        />
      </template>
      <div
        v-else-if="me.isLoading.value"
        class="mb-profile__skeleton"
        role="status"
        :aria-label="t('state.loading')"
      >
        <AgSkeleton width="68px" height="68px" radius="34px" />
        <AgSkeleton width="50%" height="20px" />
      </div>
      <ErrorState v-else-if="me.isError.value" :error="me.error.value" @retry="refresh" />
      <SignInPrompt v-else />

      <LanguageSheet
        :open="languageOpen"
        @close="languageOpen = false"
        @select="preferences.setLocale($event)"
      />
    </ion-content>
  </ion-page>
</template>

<style>
.mb-profile__title {
  display: flex;
  align-items: center;
  block-size: 56px;
  margin: 0;
  padding-inline: var(--ag-page-margin);
  font-family: var(--ag-font-display);
  font-size: 24px;
  font-weight: 600;
  color: var(--ag-ink);
}
.mb-profile__groups {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding-block-end: var(--ag-space-6);
}
.mb-profile__groups .mb-list-group__label {
  display: none;
}
.mb-profile__skeleton {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 12px var(--ag-page-margin);
}
</style>
