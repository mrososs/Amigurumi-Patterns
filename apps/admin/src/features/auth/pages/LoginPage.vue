<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRoute } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { Eye, EyeOff, KeyRound, Mail } from '@lucide/vue';
import { AgButton, PhotoImage, assets } from '@amigurumi/ui';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import { env } from '../../../app/env.ts';
import { useAdminPreferencesStore } from '../../../stores/preferences.ts';
import FormField from '../../../shared/ui/FormField.vue';
import { useAdminLogin } from '../composables/useAdminLogin.ts';
import MockCredentialsHint from '../components/MockCredentialsHint.vue';

const { t, locale } = useI18n();
const preferences = useAdminPreferencesStore();
const login = useAdminLogin();
const route = useRoute();
/** Set by the 401 handler when the cookie session ran out while the dashboard was open. */
const expired = computed(() => route.query.expired === '1');

const reveal = ref(false);
const isPrototype = env.apiMode === 'mock';

/**
 * The backdrop collage is client photography from the design prototype (licence pending confirmation). It is only
 * shown in prototype (mock) mode. Against a real API this is the public dashboard, where those photographs are not
 * shipped (see ADMIN_RELEASE_BUILD), so it shows the brand lockup instead.
 */
const collage = isPrototype
  ? [
      assets.photos.elephant,
      assets.photos.rooster,
      assets.photos.bunny,
      assets.photos.lumi,
      assets.photos.basket,
      assets.photos.brooch,
      assets.photos.chick,
      assets.photos.dollHat,
      assets.photos.texture,
    ]
  : [assets.brand.lockup];

function alt(entry: { alt: { ar: string; en: string } }): string {
  return locale.value === 'ar' ? entry.alt.ar : entry.alt.en;
}
</script>

<template>
  <div class="login">
    <section class="login__art" aria-hidden="true">
      <div class="login__grid" :class="{ 'login__grid--single': collage.length === 1 }">
        <PhotoImage
          v-for="photo in collage"
          :key="photo.src"
          :src="photo.src"
          :alt="alt(photo)"
          :position="'focus' in photo ? photo.focus : undefined"
          ratio="1 / 1"
        />
      </div>
      <p class="login__tagline">{{ t('adminMisc.login.tagline') }}</p>
    </section>

    <main class="login__panel">
      <form class="login__form" novalidate @submit.prevent="login.submit()">
        <div class="login__brand">
          <span class="login__mascot">
            <PhotoImage :src="assets.brand.mascot.src" alt="" ratio="1 / 1" />
          </span>
          <span class="login__wordmark">
            <PhotoImage
              :src="assets.brand.wordmark.src"
              :alt="alt(assets.brand.wordmark)"
              ratio="900 / 629"
            />
          </span>
        </div>

        <div>
          <h1 class="login__title">{{ t('adminMisc.login.title') }}</h1>
          <p class="login__sub">{{ t('adminMisc.login.subtitle') }}</p>
        </div>

        <p
          v-if="expired && !login.formError.value"
          class="login__notice"
          role="status"
          data-testid="session-expired"
        >
          {{ t('adminMisc.login.expired') }}
        </p>
        <p v-if="login.formError.value" class="login__alert" role="alert">
          {{ login.formError.value }}
        </p>

        <FormField :label="t('adminMisc.login.email')" :error="login.fieldErrors.email">
          <template #default="{ id, describedby, invalid }">
            <div class="login__input" :class="{ 'is-invalid': invalid }">
              <Mail :size="iconSizes.nav" :stroke-width="ICON_STROKE" aria-hidden="true" />
              <input
                :id="id"
                v-model="login.email.value"
                class="login__native"
                type="email"
                name="email"
                autocomplete="username"
                dir="ltr"
                inputmode="email"
                :aria-describedby="describedby"
                :aria-invalid="invalid"
              />
            </div>
          </template>
        </FormField>

        <FormField :label="t('adminMisc.login.password')" :error="login.fieldErrors.password">
          <template #default="{ id, describedby, invalid }">
            <div class="login__input" :class="{ 'is-invalid': invalid }">
              <KeyRound :size="iconSizes.nav" :stroke-width="ICON_STROKE" aria-hidden="true" />
              <input
                :id="id"
                v-model="login.password.value"
                class="login__native"
                :type="reveal ? 'text' : 'password'"
                name="password"
                autocomplete="current-password"
                dir="ltr"
                :aria-describedby="describedby"
                :aria-invalid="invalid"
              />
              <button
                type="button"
                class="adm-icon-btn"
                :aria-label="
                  reveal ? t('adminMisc.login.hidePassword') : t('adminMisc.login.showPassword')
                "
                :aria-pressed="reveal"
                @click="reveal = !reveal"
              >
                <EyeOff v-if="reveal" :size="iconSizes.inline + 2" :stroke-width="ICON_STROKE" />
                <Eye v-else :size="iconSizes.inline + 2" :stroke-width="ICON_STROKE" />
              </button>
            </div>
          </template>
        </FormField>

        <AgButton type="submit" block class="adm-btn" :loading="login.submitting.value">
          {{
            login.submitting.value ? t('adminMisc.login.submitting') : t('adminMisc.login.submit')
          }}
        </AgButton>

        <MockCredentialsHint v-if="isPrototype" @use="login.fill" />
        <p v-if="isPrototype" class="login__proto">{{ t('adminMisc.login.prototypeHint') }}</p>

        <button
          type="button"
          class="login__lang"
          :lang="preferences.locale === 'ar' ? 'en' : 'ar'"
          @click="preferences.setLocale(preferences.locale === 'ar' ? 'en' : 'ar')"
        >
          {{ preferences.locale === 'ar' ? t('language.en') : t('language.ar') }}
        </button>
      </form>
    </main>
  </div>
</template>

<style scoped>
.login {
  display: flex;
  min-block-size: 100dvh;
  background: var(--ag-bg);
  color: var(--ag-ink);
  font-family: var(--ag-font-ui);
}
.login__art {
  position: relative;
  flex: 1.15;
  overflow: hidden;
  background: var(--ag-soft);
}
.login__grid {
  position: absolute;
  inset: 0;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  grid-template-rows: repeat(3, minmax(0, 1fr));
  gap: 14px;
  padding: 28px;
}
.login__grid--single {
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr);
}
.login__grid :deep(.ag-photo) {
  block-size: 100%;
  aspect-ratio: auto !important;
  border-radius: 20px;
}
.login__art::after {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(0deg, rgba(43, 31, 30, 0.6), rgba(43, 31, 30, 0) 55%);
}
.login__tagline {
  position: absolute;
  z-index: 1;
  inset-inline: 44px;
  inset-block-end: 44px;
  max-inline-size: 520px;
  margin: 0;
  color: #fff;
  font-family: var(--ag-font-display);
  font-weight: 600;
  font-size: 30px;
  line-height: 1.35;
}
.login__panel {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: var(--ag-space-10);
}
.login__form {
  display: flex;
  flex-direction: column;
  gap: 18px;
  inline-size: min(400px, 100%);
}
.login__brand {
  display: flex;
  align-items: center;
  gap: 12px;
}
.login__mascot {
  display: block;
  flex: none;
  inline-size: 56px;
  block-size: 56px;
  border-radius: 16px;
  overflow: hidden;
  background: var(--ag-soft);
}
.login__mascot :deep(.ag-photo__img) {
  object-fit: contain;
}
.login__wordmark {
  display: block;
  block-size: 52px;
  aspect-ratio: 900 / 629;
}
.login__wordmark :deep(.ag-photo__img) {
  object-fit: contain;
}
.login__wordmark :deep(.ag-photo) {
  background: transparent;
}
.login__title {
  margin: 0;
  font-family: var(--ag-font-display);
  font-weight: 600;
  font-size: 32px;
  line-height: 1.3;
}
.login__sub {
  margin: 8px 0 0;
  font-size: 14.5px;
  line-height: 1.55;
  color: var(--ag-ink2);
}
.login__alert {
  margin: 0;
  padding: 10px 12px;
  border-radius: var(--ag-radius-md);
  background: color-mix(in srgb, var(--ag-error) 12%, var(--ag-surf));
  color: var(--ag-error);
  font-size: 13.5px;
  font-weight: 600;
}
.login__notice {
  margin: 0;
  padding: 10px 12px;
  border-radius: var(--ag-radius-md);
  background: var(--ag-apr);
  color: var(--ag-apr-t);
  font-size: 13.5px;
  font-weight: 600;
}
.login__input {
  display: flex;
  align-items: center;
  gap: 10px;
  min-block-size: 48px;
  padding-inline: 14px;
  border: 1.5px solid var(--ag-line2);
  border-radius: var(--ag-radius-md);
  background: var(--ag-surf);
  color: var(--ag-mut);
}
.login__input:focus-within {
  border-color: var(--ag-pri);
  box-shadow: 0 0 0 3px var(--ag-soft);
}
.login__input.is-invalid {
  border-color: var(--ag-error);
}
.login__native {
  flex: 1;
  min-inline-size: 0;
  border: 0;
  background: transparent;
  color: var(--ag-ink);
  font: inherit;
  font-size: 15px;
  text-align: start;
}
.login__native:focus {
  outline: none;
}
.login__proto {
  margin: 0;
  font-size: 12.5px;
  text-align: center;
  color: var(--ag-mut);
}
.login__lang {
  align-self: center;
  padding: 6px 12px;
  border: 0;
  background: transparent;
  color: var(--ag-pri-d);
  font: inherit;
  font-size: 13.5px;
  font-weight: 700;
  cursor: pointer;
}

@media (max-width: 959px) {
  .login__art {
    display: none;
  }
  .login__panel {
    padding: var(--ag-space-5);
  }
}
</style>
