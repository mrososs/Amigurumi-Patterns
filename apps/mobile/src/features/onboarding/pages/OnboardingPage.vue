<script setup lang="ts">
import { IonContent, IonPage } from '@ionic/vue';
import { ChevronRight, Languages } from '@lucide/vue';
import { AgButton } from '@amigurumi/ui';
import { ICON_STROKE } from '@amigurumi/design-tokens';
import OnboardingScene from '../components/OnboardingScene.vue';
import { ONBOARDING_STEPS, useOnboarding } from '../composables/useOnboarding.ts';
import { useLocale } from '../../../shared/components/useLocale.ts';

const { t, n, locale } = useLocale();
const { step, scene, isLast, next, skip, toLogin, toRegister, switchLanguage } = useOnboarding();
</script>

<template>
  <ion-page>
    <ion-content :scroll-y="false" class="mb-ob-content">
      <div class="mb-ob">
        <OnboardingScene :scene="scene" :step="step">
          <div class="mb-ob__top">
            <button
              type="button"
              class="mb-ob__lang"
              :aria-label="
                t('onboarding.switchLanguage', {
                  language: t(locale === 'ar' ? 'language.en' : 'language.ar'),
                })
              "
              data-testid="onboarding-language"
              @click="switchLanguage"
            >
              <Languages :size="16" :stroke-width="ICON_STROKE" aria-hidden="true" />
              <span>{{ locale === 'ar' ? t('language.en') : t('language.ar') }}</span>
            </button>
            <span class="mb-ob__count" dir="ltr" aria-hidden="true">
              <span>{{ n(step) }}</span><span>/</span><span>{{ n(ONBOARDING_STEPS.length) }}</span>
            </span>
          </div>
        </OnboardingScene>

        <section class="mb-ob__content" :aria-labelledby="`ob-title-${step}`">
          <div
            class="mb-ob__dots"
            role="img"
            :aria-label="
              t('onboarding.stepAria', { current: n(step), total: n(ONBOARDING_STEPS.length) })
            "
          >
            <span
              v-for="s in ONBOARDING_STEPS"
              :key="s"
              class="mb-ob__dot"
              :class="{ 'is-active': s === step }"
            />
          </div>
          <h1 :id="`ob-title-${step}`" class="mb-ob__title">
            {{ t(`onboarding.steps.${scene.messageKey}.title`) }}
          </h1>
          <p class="mb-ob__body">{{ t(`onboarding.steps.${scene.messageKey}.body`) }}</p>

          <div class="mb-ob__actions">
            <template v-if="!isLast">
              <AgButton variant="ghost" data-testid="onboarding-skip" @click="skip">
                {{ t('onboarding.skip') }}
              </AgButton>
              <AgButton block data-testid="onboarding-next" @click="next">
                {{ t('onboarding.next') }}
                <ChevronRight
                  class="mb-flip"
                  :size="18"
                  :stroke-width="ICON_STROKE"
                  aria-hidden="true"
                />
              </AgButton>
            </template>
            <template v-else>
              <AgButton variant="ghost" data-testid="onboarding-login" @click="toLogin">
                {{ t('onboarding.haveAccount') }}
              </AgButton>
              <AgButton block data-testid="onboarding-register" @click="toRegister">
                {{ t('onboarding.getStarted') }}
                <ChevronRight
                  class="mb-flip"
                  :size="18"
                  :stroke-width="ICON_STROKE"
                  aria-hidden="true"
                />
              </AgButton>
            </template>
          </div>
        </section>
      </div>
    </ion-content>
  </ion-page>
</template>

<style>
.mb-ob-content {
  --overflow: hidden;
}
.mb-ob {
  display: flex;
  flex-direction: column;
  block-size: 100%;
}
.mb-ob__top {
  position: absolute;
  inset-block-start: 12px;
  inset-inline: 16px;
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.mb-ob__lang {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  block-size: 40px;
  padding-inline: 12px;
  border: 1px solid var(--ag-line2);
  border-radius: 20px;
  background: var(--ag-surf);
  color: var(--ag-ink2);
  font: inherit;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
}
.mb-ob__lang::after {
  content: '';
  position: absolute;
  inset: -4px;
}
.mb-ob__count {
  display: flex;
  gap: 4px;
  font-size: 12px;
  font-weight: 700;
  color: var(--ag-ink2);
}
.mb-ob__content {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 0 var(--ag-space-6) calc(var(--ag-space-6) + var(--ag-safe-bottom));
  margin-block-start: var(--ag-space-4);
}
.mb-ob__dots {
  display: flex;
  justify-content: center;
  gap: 6px;
  margin-block-end: 6px;
}
.mb-ob__dot {
  inline-size: 8px;
  block-size: 8px;
  border-radius: 4px;
  background: var(--ag-line2);
  transition: inline-size 160ms;
}
.mb-ob__dot.is-active {
  inline-size: 26px;
  background: var(--ag-pri);
}
.mb-ob__title {
  margin: 0;
  font-family: var(--ag-font-display);
  font-size: var(--ag-h1-size);
  font-weight: var(--ag-h1-weight);
  line-height: var(--ag-h1-lh);
  letter-spacing: var(--ag-h1-ls, 0);
  color: var(--ag-ink);
}
.mb-ob__body {
  margin: 0;
  font-size: 15px;
  line-height: 1.6;
  color: var(--ag-ink2);
}
.mb-ob__actions {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-block-start: 6px;
}
.mb-ob__actions .ag-btn--block {
  flex: 1;
}
@media (prefers-reduced-motion: reduce) {
  .mb-ob__dot {
    transition: none;
  }
}
</style>
