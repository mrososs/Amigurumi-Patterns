<script setup lang="ts">
import { IonContent, IonPage } from '@ionic/vue';
import { Mail, UserRound } from '@lucide/vue';
import { AgButton } from '@amigurumi/ui';
import { LOCALES } from '@amigurumi/localization';
import OfflineBanner from '../../../shared/components/OfflineBanner.vue';
import SignInPrompt from '../../../shared/components/SignInPrompt.vue';
import TextField from '../../../shared/components/TextField.vue';
import TopBar from '../../../shared/components/TopBar.vue';
import { useLocale } from '../../../shared/components/useLocale.ts';
import { useSessionStore } from '../../../stores/session.ts';
import AvatarPicker from '../components/AvatarPicker.vue';
import { useAvatar } from '../composables/useAvatar.ts';
import { useEditProfile } from '../composables/useEditProfile.ts';

const { t } = useLocale();
const session = useSessionStore();
const { displayName, contentLocale, nameError, formError, saving, dirty, save } = useEditProfile();

const avatar = useAvatar();
</script>

<template>
  <ion-page>
    <TopBar :title="t('profile.editProfile.title')" fallback="/tabs/profile" />
    <ion-content>
      <OfflineBanner />
      <SignInPrompt v-if="!session.isSignedIn" />
      <form v-else class="mb-edit" novalidate @submit.prevent="save">
        <AvatarPicker
          :url="avatar.url.value"
          :name="displayName || session.user?.displayName || ''"
          :busy="avatar.busy.value"
          :problem="avatar.problem.value"
          :can-remove="avatar.hasAvatar.value"
          @choose="avatar.upload"
          @remove="avatar.remove"
        />

        <p v-if="formError" class="mb-form-alert" role="alert">{{ t(formError) }}</p>
        <TextField
          v-model="displayName"
          :label="t('profile.editProfile.name')"
          :icon="UserRound"
          name="name"
          autocomplete="name"
          :error="nameError ? t(nameError) : ''"
        />
        <TextField
          :model-value="session.user?.email ?? ''"
          :label="t('profile.editProfile.email')"
          :icon="Mail"
          type="email"
          readonly
          :hint="t('profile.editProfile.emailLocked')"
        />

        <fieldset class="mb-edit__locale">
          <legend class="mb-edit__legend">{{ t('profile.editProfile.contentLanguage') }}</legend>
          <div class="mb-edit__segment" role="radiogroup">
            <button
              v-for="code in LOCALES"
              :key="code"
              type="button"
              role="radio"
              class="mb-edit__option"
              :class="{ 'is-on': contentLocale === code }"
              :aria-checked="contentLocale === code"
              @click="contentLocale = code"
            >
              {{ t(`language.${code}`) }}
            </button>
          </div>
        </fieldset>

        <div class="mb-edit__save">
          <AgButton type="submit" block :loading="saving" :disabled="!dirty">
            {{ t('profile.editProfile.save') }}
          </AgButton>
        </div>
      </form>
    </ion-content>
  </ion-page>
</template>

<style>
.mb-edit {
  display: flex;
  flex-direction: column;
  gap: var(--ag-space-4);
  box-sizing: border-box;
  min-block-size: 100%;
  padding: 0 var(--ag-page-margin) 0;
}
.mb-edit__locale {
  margin: 0;
  padding: 0;
  border: 0;
}
.mb-edit__legend {
  margin-block-end: 6px;
  padding: 0;
  font-size: 13px;
  font-weight: 700;
  color: var(--ag-ink2);
}
.mb-edit__segment {
  display: flex;
  gap: 6px;
  padding: 4px;
  border-radius: 14px;
  background: var(--ag-sunk);
}
.mb-edit__option {
  flex: 1;
  block-size: 40px;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: var(--ag-mut);
  font: inherit;
  font-size: 14px;
  font-weight: 700;
  cursor: pointer;
}
.mb-edit__option.is-on {
  background: var(--ag-surf);
  color: var(--ag-ink);
  box-shadow: var(--ag-e1);
}
/* Save bar pinned to the bottom edge, like the design. */
.mb-edit__save {
  position: sticky;
  inset-block-end: 0;
  margin-block-start: auto;
  margin-inline: calc(-1 * var(--ag-page-margin));
  padding: 16px var(--ag-page-margin) calc(24px + var(--ag-safe-bottom));
  border-block-start: 1px solid var(--ag-line);
  background: var(--ag-bg);
}
</style>
