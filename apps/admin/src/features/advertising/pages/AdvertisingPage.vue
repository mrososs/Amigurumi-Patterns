<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { FlaskConical } from '@lucide/vue';
import { AgSkeleton } from '@amigurumi/ui';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import { env } from '../../../app/env.ts';
import { useAdminSessionStore } from '../../../stores/session.ts';
import Drawer from '../../../shared/ui/Drawer.vue';
import ErrorState from '../../../shared/ui/ErrorState.vue';
import PageHeader from '../../../shared/ui/PageHeader.vue';
import { SLOTS, slotKey } from '../model.ts';
import { useAdPlacements } from '../composables/useAdPlacements.ts';
import PlacementCard from '../components/PlacementCard.vue';
import PlacementFormPanel from '../components/PlacementFormPanel.vue';

const { t } = useI18n();
const session = useAdminSessionStore();
const ads = useAdPlacements();
/** The "sample" look is for prototype mode only; against a real API the notice is a plain information banner. */
const prototype = env.apiMode === 'mock';

const failed = computed(() => ads.query.isError.value && ads.items.value.length === 0);
const drawerTitle = computed(() =>
  ads.editingSlot.value ? t(`adminMisc.advertising.slot.${slotKey(ads.editingSlot.value)}`) : '',
);
</script>

<template>
  <section class="adm-page">
    <PageHeader
      :title="t('adminMisc.advertising.title')"
      :subtitle="t('adminMisc.advertising.subtitle')"
    />

    <div
      class="adm-banner"
      :class="prototype ? 'adm-banner--sample' : 'adm-banner--info'"
      role="note"
      data-testid="ads-sample-notice"
    >
      <FlaskConical
        class="adm-banner__icon"
        :size="iconSizes.nav"
        :stroke-width="ICON_STROKE"
        aria-hidden="true"
      />
      <div>
        <span class="adm-banner__title">{{
          t(
            prototype
              ? 'adminMisc.advertising.sample.title'
              : 'adminMisc.advertising.sample.titleLive',
          )
        }}</span>
        {{ t('adminMisc.advertising.sample.body') }}
      </div>
    </div>
    <p v-if="!session.isOwner" class="adm-banner adm-banner--info" role="note">
      {{ t('adminMisc.advertising.ownerOnly') }}
    </p>

    <div class="adm-split">
      <section class="adm-card adm-split__main" aria-labelledby="placements-title">
        <div class="adm-card__head">
          <div>
            <h2 id="placements-title" class="adm-card__title">
              {{ t('adminMisc.advertising.placements.title') }}
            </h2>
            <p class="adm-card__sub">{{ t('adminMisc.advertising.placements.subtitle') }}</p>
          </div>
        </div>
        <ErrorState v-if="failed" :error="ads.query.error.value" @retry="ads.query.refetch()" />
        <AgSkeleton v-else-if="ads.query.isPending.value" height="180px" />
        <ul v-else class="list">
          <PlacementCard
            v-for="slot in SLOTS"
            :key="slot"
            :ad-slot="slot"
            :placement="ads.bySlot.value.get(slot) ?? null"
            :can-edit="session.isOwner"
            :selected="ads.editingSlot.value === slot"
            @edit="ads.edit(slot)"
          />
        </ul>
      </section>

      <Drawer
        :open="ads.form.value !== null"
        :title="drawerTitle"
        :close-label="t('adminMisc.advertising.close')"
        @close="ads.close()"
      >
        <PlacementFormPanel
          v-if="ads.form.value"
          v-model="ads.form.value"
          :errors="ads.errors.value"
          :form-error="ads.formError.value"
          :saving="ads.saving.value"
          @submit="ads.save()"
        />
      </Drawer>
    </div>
  </section>
</template>

<style scoped>
.list {
  margin: 0;
  padding: 0;
  list-style: none;
}
</style>
