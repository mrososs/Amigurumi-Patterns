<script setup lang="ts">
import { computed } from 'vue';
import { IonContent, IonPage } from '@ionic/vue';
import { BookOpen, Search } from '@lucide/vue';
import { ICON_STROKE } from '@amigurumi/design-tokens';
import AdSlot from '../../../shared/components/AdSlot.vue';
import CategoryBubble from '../../../shared/components/CategoryBubble.vue';
import EmptyState from '../../../shared/components/EmptyState.vue';
import ErrorState from '../../../shared/components/ErrorState.vue';
import OfflineBanner from '../../../shared/components/OfflineBanner.vue';
import VerifyEmailBanner from '../../../shared/components/VerifyEmailBanner.vue';
import PullRefresher from '../../../shared/components/PullRefresher.vue';
import { useAdPlacements } from '../../../shared/components/useAdPlacements.ts';
import { useLocale } from '../../../shared/components/useLocale.ts';
import { useSavedPatterns } from '../../../shared/components/useSavedPatterns.ts';
import ContinueReading from '../components/ContinueReading.vue';
import HomeHeader from '../components/HomeHeader.vue';
import HomeSkeleton from '../components/HomeSkeleton.vue';
import PatternRail from '../components/PatternRail.vue';
import WeeklyHero from '../components/WeeklyHero.vue';
import { useHomeFeed } from '../composables/useHomeFeed.ts';

const { t } = useLocale();
const { feed, index, hero, featured, newest, isEmpty, resume, hasUnread, refresh } = useHomeFeed();
const { forSlot } = useAdPlacements();
const { isSaved, toggle } = useSavedPatterns();
const homeAd = computed(() => forSlot('home-between-sections'));
</script>

<template>
  <ion-page>
    <ion-content>
      <PullRefresher :refresh="refresh" />
      <HomeHeader :unread="hasUnread" />
      <router-link to="/tabs/explore" class="mb-home-search" data-testid="home-search">
        <Search :size="19" :stroke-width="ICON_STROKE" aria-hidden="true" />
        <span>{{ t('home.searchPlaceholder') }}</span>
      </router-link>
      <OfflineBanner />
      <VerifyEmailBanner />

      <HomeSkeleton v-if="feed.isPending.value" />
      <ErrorState v-else-if="feed.isError.value" :error="feed.error.value" @retry="refresh" />
      <EmptyState
        v-else-if="isEmpty"
        :title="t('home.empty.title')"
        :body="t('home.empty.body')"
        :icon="BookOpen"
      />
      <template v-else>
        <WeeklyHero v-if="hero" :pattern="hero" :category-name="index.nameOf(hero.categoryId)" />

        <nav
          v-if="index.visibleCategories.value.length > 0"
          class="mb-bubbles"
          :aria-label="t('home.categories')"
        >
          <CategoryBubble
            v-for="category in index.visibleCategories.value"
            :key="category.id"
            :category="category"
            :cover="index.coverOf(category.id)"
            @cover-failed="index.reportBroken"
          />
        </nav>

        <ContinueReading v-if="resume" :pattern="resume.pattern" :progress="resume.progress" />

        <PatternRail
          :title="t('home.latest')"
          :patterns="newest"
          :category-name="index.nameOf"
          :is-saved="isSaved"
          :action-label="t('home.all')"
          action-to="/tabs/explore"
          @toggle-save="toggle"
        />

        <div v-if="homeAd" class="mb-home-ad">
          <AdSlot :placement="homeAd" />
        </div>

        <PatternRail
          :title="t('home.featured')"
          :patterns="featured"
          :category-name="index.nameOf"
          :is-saved="isSaved"
          @toggle-save="toggle"
        />
        <div class="mb-home-end" />
      </template>
    </ion-content>
  </ion-page>
</template>

<style>
.mb-home-search {
  display: flex;
  align-items: center;
  gap: 10px;
  block-size: var(--ag-target);
  margin-inline: var(--ag-page-margin);
  padding-inline: 14px;
  border: 1px solid var(--ag-line);
  border-radius: 24px;
  background: var(--ag-surf);
  color: var(--ag-mut);
  font-size: 14.5px;
  text-decoration: none;
}
.mb-bubbles {
  display: flex;
  gap: 10px;
  margin-block-start: 16px;
  padding-inline: var(--ag-page-margin);
  overflow-x: auto;
  scrollbar-width: none;
}
.mb-bubbles::-webkit-scrollbar {
  display: none;
}
.mb-home-ad {
  margin: 20px var(--ag-page-margin) 0;
}
.mb-home-end {
  block-size: var(--ag-space-6);
}
</style>
