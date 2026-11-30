<script setup lang="ts">
import { IonContent, IonPage } from '@ionic/vue';
import { Camera, Mail, UserRound } from '@lucide/vue';
import { AgButton, assets } from '@amigurumi/ui';
import { ICON_STROKE } from '@amigurumi/design-tokens';
import { LOCALES } from '@amigurumi/localization';
import AssetImage from '../../../shared/components/AssetImage.vue';
import TextField from '../../../shared/components/TextField.vue';
import TopBar from '../../../shared/components/TopBar.vue';
import { useLocale } from '../../../shared/components/useLocale.ts';
import { useToast } from '../../../shared/components/useToast.ts';
import { useSessionStore } from '../../../stores/session.ts';
import { useEditProfile } from '../composables/useEditProfile.ts';

const { t } = useLocale();
const toast = useToast();
const session = useSessionStore();
const { displayName, contentLocale, nameError, formError, saving, dirty, save } = useEditProfile();

function photoUnavailable(): void {
  toast(t('profile.editProfile.photoPrototype'));
}
</script>

<template>
  <ion-page>
    <TopBar :title="t('profile.editProfile.title')" fallback="/tabs/profile" />
    <ion-content>
      <form class="mb-edit" novalidate @submit.prevent="save">
        <div class="mb-edit__photo">
          <span class="mb-edit__avatar">
            <AssetImage :asset="assets.brand.mascot" contain decorative />
            <button
              type="button"
              class="mb-edit__camera"
              :aria-label="t('profile.editProfile.changePhoto')"
              @click="photoUnavailable"
            >
              <Camera :size="16" :stroke-width="ICON_STROKE" aria-hidden="true" />
            </button>
          </span>
          <button type="button" class="mb-edit__change" @click="photoUnavailable">
            {{ t('profile.editProfile.changePhoto') }}
          </button>
        </div>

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
.mb-edit__photo {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  margin-block: 8px 6px;
}
.mb-edit__avatar {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  inline-size: 96px;
  block-size: 96px;
  border-radius: 48px;
  background: var(--ag-soft);
}
.mb-edit__avatar .mb-asset {
  inline-size: 84px;
}
.mb-edit__camera {
  position: absolute;
  inset-block-end: 0;
  inset-inline-end: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  inline-size: 36px;
  block-size: 36px;
  padding: 0;
  border: 3px solid var(--ag-bg);
  border-radius: 18px;
  background: var(--ag-pri);
  color: var(--ag-onpri);
  cursor: pointer;
}
.mb-edit__change {
  min-block-size: 36px;
  padding: 0 8px;
  border: 0;
  background: transparent;
  color: var(--ag-pri-d);
  font: inherit;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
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
