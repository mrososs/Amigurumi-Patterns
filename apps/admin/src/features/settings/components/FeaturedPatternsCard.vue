<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { Plus } from '@lucide/vue';
import { AgButton, AgSkeleton } from '@amigurumi/ui';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import { useFormat } from '../../../shared/composables/useFormat.ts';
import ErrorState from '../../../shared/ui/ErrorState.vue';
import SearchField from '../../../shared/ui/SearchField.vue';
import { useFeaturedPatterns } from '../composables/useFeaturedPatterns.ts';
import FeaturedRow from './FeaturedRow.vue';

const { t } = useI18n();
const fmt = useFormat();
const featured = useFeaturedPatterns();

const failed = computed(() => featured.settings.isError.value && !featured.settings.data.value);
const savedAt = computed(() => featured.settings.data.value?.updatedAt ?? null);
</script>

<template>
  <section id="featured" class="adm-card" aria-labelledby="featured-title">
    <div class="adm-card__head">
      <div>
        <h2 id="featured-title" class="adm-card__title">
          {{ t('adminMisc.settings.featured.title') }}
        </h2>
        <p class="adm-card__sub">{{ t('adminMisc.settings.featured.subtitle') }}</p>
      </div>
      <span class="adm-hint" data-testid="featured-count">
        {{
          t('adminMisc.settings.featured.count', {
            count: fmt.number(featured.ids.value.length),
            max: fmt.number(featured.max),
          })
        }}
      </span>
    </div>

    <ErrorState
      v-if="failed"
      :error="featured.settings.error.value"
      :title="t('adminMisc.settings.featured.loadFailed')"
      @retry="featured.settings.refetch()"
    />
    <AgSkeleton v-else-if="featured.settings.isPending.value" height="120px" />
    <div v-else class="adm-stack">
      <p v-if="!featured.canEdit.value" class="adm-banner adm-banner--info" role="note">
        {{ t('adminMisc.settings.featured.readOnly') }}
      </p>
      <p v-if="featured.stale.value" class="adm-banner adm-banner--error" role="alert">
        {{ t('adminMisc.settings.featured.stale') }}
      </p>

      <p v-if="featured.ids.value.length === 0" class="adm-muted">
        {{ t('adminMisc.settings.featured.empty') }}
      </p>
      <ol v-else class="list" data-testid="featured-list">
        <FeaturedRow
          v-for="(id, index) in featured.ids.value"
          :id="id"
          :key="id"
          :index="index"
          :count="featured.ids.value.length"
          :known="featured.known.value.get(id)"
          :can-edit="featured.canEdit.value"
          @up="featured.move(index, -1)"
          @down="featured.move(index, 1)"
          @remove="featured.remove(id)"
        />
      </ol>

      <div v-if="featured.canEdit.value" class="picker">
        <SearchField
          :model-value="featured.searchTerm.value"
          :placeholder="t('adminMisc.settings.featured.searchPlaceholder')"
          :label="t('adminMisc.settings.featured.search')"
          @update:model-value="featured.searchTerm.value = $event"
        />
        <p v-if="featured.full.value" class="adm-hint" role="status">
          {{ t('adminMisc.settings.featured.full') }}
        </p>
        <p v-if="featured.candidates.value.length === 0" class="adm-muted">
          {{ t('adminMisc.settings.featured.searchEmpty') }}
        </p>
        <ul v-else class="picker__list">
          <li v-for="pattern in featured.candidates.value" :key="pattern.id" class="picker__item">
            <span class="picker__title">{{ pattern.title }}</span>
            <span v-if="featured.ids.value.includes(pattern.id)" class="adm-hint">
              {{ t('adminMisc.settings.featured.added') }}
            </span>
            <button
              v-else
              type="button"
              class="adm-icon-btn"
              :disabled="featured.full.value"
              :aria-label="t('adminMisc.settings.featured.add', { title: pattern.title })"
              @click="featured.add(pattern.id)"
            >
              <Plus :size="iconSizes.inline + 1" :stroke-width="ICON_STROKE" />
            </button>
          </li>
        </ul>
      </div>

      <p v-if="featured.formError.value" class="adm-error" role="alert">
        {{ featured.formError.value }}
      </p>

      <div v-if="featured.canEdit.value" class="adm-row">
        <AgButton
          class="adm-btn"
          :disabled="!featured.dirty.value"
          :loading="featured.saving.value"
          @click="featured.submit()"
        >
          {{ t('adminMisc.settings.featured.save') }}
        </AgButton>
        <AgButton
          variant="secondary"
          class="adm-btn"
          :disabled="!featured.dirty.value || featured.saving.value"
          @click="featured.reset()"
        >
          {{ t('adminMisc.settings.featured.reset') }}
        </AgButton>
      </div>
      <p class="adm-hint">
        {{
          savedAt
            ? t('adminMisc.settings.featured.lastSaved', { when: fmt.dateTime(savedAt) })
            : t('adminMisc.settings.app.neverSaved')
        }}
      </p>
    </div>
  </section>
</template>

<style scoped>
.list {
  margin: 0;
  padding: 0;
  list-style: none;
}
.picker {
  display: grid;
  gap: var(--ag-space-2);
  padding-block-start: var(--ag-space-3);
  border-block-start: 1px solid var(--ag-line);
}
.picker__list {
  display: grid;
  gap: 2px;
  max-block-size: 220px;
  overflow-y: auto;
  margin: 0;
  padding: 0;
  list-style: none;
}
.picker__item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--ag-space-3);
  padding: 4px 8px;
  border-radius: var(--ag-radius-sm);
  font-size: 13.5px;
}
.picker__item:hover {
  background: var(--ag-sunk);
}
.picker__title {
  min-inline-size: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
