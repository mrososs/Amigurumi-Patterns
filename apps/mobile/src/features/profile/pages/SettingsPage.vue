<script setup lang="ts">
import { computed, ref } from 'vue';
import { IonAlert, IonContent, IonPage } from '@ionic/vue';
import { useRouter } from 'vue-router';
import {
  AlignLeft,
  BellRing,
  FileText,
  Info,
  Languages,
  LogIn,
  LogOut,
  Mail,
  Megaphone,
  ShieldCheck,
  Sparkles,
  Trash2,
} from '@lucide/vue';
import { env } from '../../../app/env.ts';
import ListGroup from '../../../shared/components/ListGroup.vue';
import OfflineBanner from '../../../shared/components/OfflineBanner.vue';
import { errorMessageKey } from '../../../shared/components/apiErrors.ts';
import ListRow from '../../../shared/components/ListRow.vue';
import ToggleSwitch from '../../../shared/components/ToggleSwitch.vue';
import TopBar from '../../../shared/components/TopBar.vue';
import { useLocale } from '../../../shared/components/useLocale.ts';
import { useToast } from '../../../shared/components/useToast.ts';
import { usePreferencesStore } from '../../../stores/preferences.ts';
import { useSessionStore } from '../../../stores/session.ts';
import LanguageSheet from '../components/LanguageSheet.vue';
import PrototypeNotice from '../components/PrototypeNotice.vue';
import ReadingPrefsSheet from '../components/ReadingPrefsSheet.vue';
import { useAccountActions } from '../composables/useAccountActions.ts';
import { useNotificationPrefs, type PreferenceKey } from '../composables/useNotificationPrefs.ts';

/** Version shown in "About". The native build will replace this with the app's real version. */
const APP_VERSION = '1.0';

const { t, n } = useLocale();
const router = useRouter();
const toast = useToast();
const preferences = usePreferencesStore();
const session = useSessionStore();
const { signOut, deleteAccount } = useAccountActions();
const { prefs, query: prefsQuery, set } = useNotificationPrefs();

const languageOpen = ref(false);
const readingOpen = ref(false);
const deleteOpen = ref(false);

const readingValue = computed(() =>
  t('profile.settings.readingValue', {
    theme: t(`theme.${preferences.reading.theme}`),
    size: n(preferences.reading.fontSize),
  }),
);

const TOGGLES: readonly { key: PreferenceKey; label: string; icon: typeof BellRing }[] = [
  { key: 'newPatterns', label: 'profile.settings.newPatterns', icon: Sparkles },
  { key: 'reminders', label: 'profile.settings.reminders', icon: BellRing },
  { key: 'announcements', label: 'profile.settings.announcements', icon: Megaphone },
];

const deleteButtons = computed(() => [
  { text: t('profile.settings.delete.cancel'), role: 'cancel' },
  {
    text: t('profile.settings.delete.confirm'),
    role: 'destructive',
    cssClass: 'mb-alert__danger',
    handler: () => {
      void deleteAccount();
    },
  },
]);

function placeholder(): void {
  toast(t('profile.placeholderPage'));
}
</script>

<template>
  <ion-page>
    <TopBar :title="t('profile.settings.title')" fallback="/tabs/profile" />
    <ion-content>
      <OfflineBanner />
      <ListGroup :label="t('profile.settings.general')">
        <ListRow
          :icon="Languages"
          :label="t('profile.settings.appLanguage')"
          :value="t(`language.${preferences.locale}`)"
          data-testid="settings-language"
          @select="languageOpen = true"
        />
        <ListRow
          :icon="AlignLeft"
          :label="t('profile.settings.readingPrefs')"
          :value="readingValue"
          data-testid="settings-reading"
          @select="readingOpen = true"
        />
      </ListGroup>

      <ListGroup :label="t('profile.settings.notificationsGroup')">
        <ListRow
          v-for="toggle in TOGGLES"
          :key="toggle.key"
          :icon="toggle.icon"
          :label="t(toggle.label)"
          static
        >
          <ToggleSwitch
            :model-value="prefs?.[toggle.key] ?? false"
            :label="t(toggle.label)"
            :disabled="!session.isSignedIn || prefs === null"
            :data-testid="`toggle-${toggle.key}`"
            @update:model-value="set(toggle.key, $event)"
          />
        </ListRow>
      </ListGroup>
      <p class="mb-settings__hint">
        {{
          session.isSignedIn
            ? t('profile.settings.notificationsHint')
            : t('profile.settings.notificationsSignIn')
        }}
      </p>
      <div
        v-if="session.isSignedIn && prefsQuery.isError.value"
        class="mb-settings__prefs-error"
        role="alert"
        data-testid="prefs-error"
      >
        <span>{{ t(errorMessageKey(prefsQuery.error.value)) }}</span>
        <button type="button" @click="prefsQuery.refetch()">{{ t('actions.retry') }}</button>
      </div>

      <ListGroup :label="t('profile.settings.aboutGroup')">
        <ListRow
          :icon="ShieldCheck"
          :label="t('profile.settings.privacy')"
          chevron
          @select="placeholder"
        />
        <ListRow
          :icon="FileText"
          :label="t('profile.settings.terms')"
          chevron
          @select="placeholder"
        />
        <ListRow
          :icon="Mail"
          :label="t('profile.settings.contact')"
          chevron
          @select="placeholder"
        />
        <ListRow
          :icon="Info"
          :label="t('profile.settings.about')"
          :value="t('profile.settings.version', { version: APP_VERSION })"
          @select="placeholder"
        />
      </ListGroup>

      <div class="mb-settings__account">
        <ListGroup v-if="session.isSignedIn">
          <ListRow
            :icon="LogOut"
            :label="t('profile.settings.signOut')"
            data-testid="settings-sign-out"
            @select="signOut"
          />
          <ListRow
            :icon="Trash2"
            :label="t('profile.settings.deleteAccount')"
            danger
            data-testid="settings-delete"
            @select="deleteOpen = true"
          />
        </ListGroup>
        <ListGroup v-else>
          <ListRow
            :icon="LogIn"
            :label="t('profile.settings.signIn')"
            @select="router.push('/auth/login')"
          />
        </ListGroup>
      </div>

      <!-- what the in-browser mock simulates; a client build against the real API never shows it -->
      <PrototypeNotice v-if="env.apiMode === 'mock'" />
      <div class="mb-settings__end" />

      <LanguageSheet
        :open="languageOpen"
        @close="languageOpen = false"
        @select="preferences.setLocale($event)"
      />
      <ReadingPrefsSheet :open="readingOpen" @close="readingOpen = false" />
      <ion-alert
        class="mb-alert"
        :is-open="deleteOpen"
        :header="t('profile.settings.delete.title')"
        :message="t('profile.settings.delete.body')"
        :buttons="deleteButtons"
        @did-dismiss="deleteOpen = false"
      />
    </ion-content>
  </ion-page>
</template>

<style>
.mb-settings__prefs-error {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin: 8px var(--ag-page-margin) 0;
  padding: 8px 12px;
  border-radius: var(--ag-radius-md);
  background: color-mix(in srgb, var(--ag-error) 12%, var(--ag-surf));
  color: var(--ag-error);
  font-size: 13px;
  font-weight: 600;
}
.mb-settings__prefs-error button {
  min-block-size: var(--ag-target);
  padding: 0 8px;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  font-weight: 800;
  cursor: pointer;
}
.mb-settings__hint {
  margin: 8px var(--ag-page-margin) 0;
  font-size: 12px;
  color: var(--ag-mut);
}
.mb-settings__account {
  margin-block-start: 16px;
}
.mb-settings__account .mb-list-group__label {
  display: none;
}
.mb-settings__end {
  block-size: var(--ag-space-8);
}
</style>
