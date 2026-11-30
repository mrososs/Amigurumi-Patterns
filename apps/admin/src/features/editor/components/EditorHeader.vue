<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink } from 'vue-router';
import { useI18n } from 'vue-i18n';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  CalendarClock,
  CircleCheck,
  Eye,
  LoaderCircle,
  Save,
  Send,
  TriangleAlert,
  Undo2,
} from '@lucide/vue';
import { ICON_STROKE } from '@amigurumi/design-tokens';
import { AgButton } from '@amigurumi/ui';
import { formatRelative, type LocaleCode } from '@amigurumi/localization';
import RowMenu from '../../../shared/ui/RowMenu.vue';
import { useEditorContext } from '../composables/context.ts';
import { autosaveNote, saveIndicator } from '../model/saveStatus.ts';
import StatusChip from './StatusChip.vue';

const props = defineProps<{ autosaveDelay: number; busy?: boolean }>();
defineEmits<{
  save: [];
  publish: [];
  schedule: [];
  unpublish: [];
  resolve: [];
  archive: [];
  restore: [];
}>();
const { t } = useI18n();
const { draft, canEdit, isEditor, uiLocale } = useEditorContext();

const indicator = computed(() =>
  saveIndicator({
    saveState: draft.saveState.value,
    dirty: draft.dirty.value,
    isNew: draft.isNew.value,
  }),
);
const note = computed(() =>
  autosaveNote({
    enabled: draft.autosaveEnabled.value,
    isNew: draft.isNew.value,
    status: draft.meta.value.status,
    delayMs: props.autosaveDelay,
  }),
);
const when = computed(() =>
  draft.lastSavedAt.value
    ? formatRelative(draft.lastSavedAt.value, uiLocale.value as LocaleCode)
    : '',
);
const isLive = computed(
  () => draft.meta.value.status === 'published' || draft.meta.value.status === 'scheduled',
);
const title = computed(() => draft.form.title.trim() || t('adminEditor.page.untitled'));
const previewTo = computed(() =>
  draft.patternId.value ? `/patterns/${draft.patternId.value}/preview` : null,
);
</script>

<template>
  <header class="ed-header">
    <RouterLink
      to="/patterns"
      class="ed-icon-btn ed-icon-btn--ring"
      :aria-label="t('adminEditor.header.back')"
    >
      <ArrowLeft :size="18" :stroke-width="ICON_STROKE" aria-hidden="true" />
    </RouterLink>

    <div class="ed-header__crumbs">
      <span class="ed-header__trail">{{ t('adminEditor.page.breadcrumb') }} /</span>
      <strong class="ed-header__title" dir="auto">
        {{ draft.isNew.value ? t('adminEditor.page.newTitle') : title }}
      </strong>
      <StatusChip :status="draft.meta.value.status" :is-new="draft.isNew.value" />
    </div>

    <div class="ed-header__state" role="status" aria-live="polite">
      <span class="ed-save" :class="`ed-save--${indicator}`">
        <LoaderCircle
          v-if="indicator === 'saving'"
          class="ed-spin"
          :size="14"
          :stroke-width="ICON_STROKE"
          aria-hidden="true"
        />
        <CircleCheck
          v-else-if="indicator === 'saved'"
          :size="14"
          :stroke-width="ICON_STROKE"
          aria-hidden="true"
        />
        <TriangleAlert
          v-else-if="indicator === 'error' || indicator === 'conflict' || indicator === 'blocked'"
          :size="14"
          :stroke-width="ICON_STROKE"
          aria-hidden="true"
        />
        <span v-else class="ed-save__dot" aria-hidden="true" />
        {{ t(`adminEditor.save.${indicator}`, { when }) }}
      </span>
      <button
        v-if="indicator === 'conflict'"
        class="ed-link-btn"
        type="button"
        @click="$emit('resolve')"
      >
        {{ t('adminEditor.save.resolve') }}
      </button>
      <span v-if="canEdit" class="ed-header__note">{{ t(`adminEditor.autosave.${note}`) }}</span>
    </div>

    <div class="ed-header__actions">
      <AgButton
        v-if="canEdit"
        variant="secondary"
        :loading="draft.saveState.value === 'saving'"
        @click="$emit('save')"
      >
        <Save :size="16" :stroke-width="ICON_STROKE" aria-hidden="true" />
        {{ isLive ? t('adminEditor.header.saveChanges') : t('adminEditor.header.save') }}
      </AgButton>
      <RouterLink v-if="previewTo" :to="previewTo" class="ag-btn ag-btn--secondary ag-btn--md">
        <Eye :size="16" :stroke-width="ICON_STROKE" aria-hidden="true" />
        {{ t('adminEditor.header.preview') }}
      </RouterLink>
      <template v-if="canEdit">
        <AgButton v-if="isLive" variant="secondary" :disabled="busy" @click="$emit('unpublish')">
          <Undo2 :size="16" :stroke-width="ICON_STROKE" aria-hidden="true" />
          {{ t('adminEditor.header.unpublish') }}
        </AgButton>
        <template v-else>
          <AgButton variant="secondary" :disabled="busy" @click="$emit('schedule')">
            <CalendarClock :size="16" :stroke-width="ICON_STROKE" aria-hidden="true" />
            {{ t('adminEditor.header.schedule') }}
          </AgButton>
          <AgButton :disabled="busy" @click="$emit('publish')">
            <Send :size="16" :stroke-width="ICON_STROKE" aria-hidden="true" />
            {{ t('actions.publish') }}
          </AgButton>
        </template>
      </template>
      <AgButton
        v-if="isEditor && draft.readOnly.value"
        variant="secondary"
        :disabled="busy"
        @click="$emit('restore')"
      >
        <ArchiveRestore :size="16" :stroke-width="ICON_STROKE" aria-hidden="true" />
        {{ t('adminEditor.header.restore') }}
      </AgButton>
      <RowMenu
        v-if="isEditor && !draft.isNew.value && !draft.readOnly.value"
        :label="t('adminEditor.header.more')"
      >
        <button type="button" role="menuitem" class="adm-menu-item" @click="$emit('archive')">
          <Archive :size="16" :stroke-width="ICON_STROKE" aria-hidden="true" />
          {{ t('adminEditor.header.archive') }}
        </button>
      </RowMenu>
    </div>
  </header>
</template>
