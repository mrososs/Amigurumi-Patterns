<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { FlaskConical, ShieldCheck } from '@lucide/vue';
import { AgBadge } from '@amigurumi/ui';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import { LOCALES } from '@amigurumi/localization';
import { env } from '../../../app/env.ts';
import { useAdminPreferencesStore } from '../../../stores/preferences.ts';
import { useAdminSessionStore } from '../../../stores/session.ts';
import { useFormat } from '../../../shared/composables/useFormat.ts';
import PageHeader from '../../../shared/ui/PageHeader.vue';
import AppSettingsCard from '../components/AppSettingsCard.vue';
import ChangePasswordCard from '../components/ChangePasswordCard.vue';
import FeaturedPatternsCard from '../components/FeaturedPatternsCard.vue';
import { PROTOTYPE_ITEMS, isSimulated } from '../model.ts';

const { t } = useI18n();
const fmt = useFormat();
const session = useAdminSessionStore();
const preferences = useAdminPreferencesStore();

const admin = computed(() => session.admin);
const modeKey = computed(() =>
  env.apiMode === 'mock' ? 'modeMock' : env.apiMode === 'local' ? 'modeLocal' : 'modeStaging',
);
const isPrototype = env.apiMode === 'mock';
</script>

<template>
  <section class="adm-page">
    <PageHeader
      :title="t('adminMisc.settings.title')"
      :subtitle="t('adminMisc.settings.subtitle')"
    />

    <div class="grid">
      <section class="adm-card" aria-labelledby="profile-title">
        <div class="adm-card__head">
          <div>
            <h2 id="profile-title" class="adm-card__title">
              {{ t('adminMisc.settings.profile.title') }}
            </h2>
            <p class="adm-card__sub">{{ t('adminMisc.settings.profile.subtitle') }}</p>
          </div>
        </div>
        <dl v-if="admin" class="facts">
          <div>
            <dt>{{ t('adminMisc.settings.profile.name') }}</dt>
            <dd>{{ admin.displayName }}</dd>
          </div>
          <div>
            <dt>{{ t('adminMisc.settings.profile.email') }}</dt>
            <dd dir="ltr">{{ admin.email }}</dd>
          </div>
          <div>
            <dt>{{ t('adminMisc.settings.profile.role') }}</dt>
            <dd>
              <AgBadge tone="primary">{{ t(`adminShell.roles.${admin.role}`) }}</AgBadge>
            </dd>
          </div>
          <div>
            <dt>{{ t('adminMisc.settings.profile.lastSignIn') }}</dt>
            <dd>
              {{ admin.lastLoginAt ? fmt.dateTime(admin.lastLoginAt) : t('adminMisc.users.never') }}
            </dd>
          </div>
          <div>
            <dt>{{ t('adminMisc.settings.profile.memberSince') }}</dt>
            <dd>{{ fmt.date(admin.createdAt) }}</dd>
          </div>
        </dl>
        <p v-if="admin" class="adm-hint hint">
          <ShieldCheck :size="iconSizes.inline" :stroke-width="ICON_STROKE" aria-hidden="true" />
          {{ t(`adminShell.roleHint.${admin.role}`) }}
        </p>
        <p class="adm-hint">{{ t('adminMisc.settings.profile.readOnly') }}</p>
      </section>

      <section class="adm-card" aria-labelledby="lang-title">
        <div class="adm-card__head">
          <div>
            <h2 id="lang-title" class="adm-card__title">
              {{ t('adminMisc.settings.interface.title') }}
            </h2>
            <p class="adm-card__sub">{{ t('adminMisc.settings.interface.subtitle') }}</p>
          </div>
        </div>
        <fieldset class="radios">
          <legend class="sr-only">{{ t('adminMisc.settings.interface.label') }}</legend>
          <label
            v-for="code in LOCALES"
            :key="code"
            class="radio"
            :class="{ 'is-checked': preferences.locale === code }"
          >
            <input
              type="radio"
              name="interface-language"
              class="radio__input"
              :value="code"
              :checked="preferences.locale === code"
              @change="preferences.setLocale(code)"
            />
            <span class="radio__label" :lang="code">{{
              t(`adminMisc.settings.interface.${code}`)
            }}</span>
          </label>
        </fieldset>
      </section>
    </div>

    <div class="grid">
      <ChangePasswordCard />
      <AppSettingsCard />
    </div>
    <FeaturedPatternsCard />

    <section class="adm-card" aria-labelledby="proto-title" data-testid="prototype-status">
      <div class="adm-card__head">
        <div>
          <h2 id="proto-title" class="adm-card__title">
            {{ t('adminMisc.settings.prototype.title') }}
          </h2>
          <p class="adm-card__sub">{{ t('adminMisc.settings.prototype.subtitle') }}</p>
        </div>
        <AgBadge :tone="isPrototype ? 'apricot' : 'sage'">
          <FlaskConical
            v-if="isPrototype"
            :size="iconSizes.inline"
            :stroke-width="ICON_STROKE"
            aria-hidden="true"
          />
          {{ t('adminMisc.settings.prototype.mode') }}: {{ env.apiMode }}
        </AgBadge>
      </div>
      <p class="mode">{{ t(`adminMisc.settings.prototype.${modeKey}`) }}</p>
      <ul class="items">
        <li v-for="item in PROTOTYPE_ITEMS" :key="item" class="item">
          <AgBadge :tone="isSimulated(item, env.apiMode) ? 'apricot' : 'sage'">
            {{
              isSimulated(item, env.apiMode)
                ? t('adminMisc.settings.prototype.simulated')
                : t('adminMisc.settings.prototype.real')
            }}
          </AgBadge>
          <span>{{ t(`adminMisc.settings.prototype.items.${item}`) }}</span>
        </li>
      </ul>
    </section>
  </section>
</template>

<style scoped>
.grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 18px;
}
.facts {
  display: grid;
  gap: 12px;
  margin: 0 0 var(--ag-space-4);
  font-size: 14px;
}
.facts > div {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--ag-space-3);
}
.facts dt {
  color: var(--ag-mut);
}
.facts dd {
  margin: 0;
  font-weight: 700;
}
.hint {
  display: flex;
  gap: 6px;
  align-items: center;
}
.radios {
  display: grid;
  gap: var(--ag-space-3);
  margin: 0;
  padding: 0;
  border: 0;
}
.radio {
  display: flex;
  align-items: center;
  gap: var(--ag-space-3);
  min-block-size: 48px;
  padding-inline: 14px;
  border: 1.5px solid var(--ag-line2);
  border-radius: var(--ag-radius-md);
  background: var(--ag-surf);
  cursor: pointer;
}
.radio.is-checked {
  border-color: var(--ag-pri);
  background: var(--ag-soft);
}
.radio__input {
  accent-color: var(--ag-pri);
  inline-size: 18px;
  block-size: 18px;
}
.radio__label {
  font-weight: 700;
}
.mode {
  margin: 0 0 var(--ag-space-3);
  font-size: 14px;
}
.items {
  display: grid;
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.item {
  display: flex;
  align-items: flex-start;
  gap: var(--ag-space-3);
  font-size: 13.5px;
  line-height: 1.5;
}
@media (max-width: 1179px) {
  .grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
