<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { CircleCheck, CircleX, Info, LoaderCircle, TriangleAlert } from '@lucide/vue';
import { ICON_STROKE } from '@amigurumi/design-tokens';
import { AgButton } from '@amigurumi/ui';
import { useEditorContext } from '../composables/context.ts';
import type { PublishFlow } from '../composables/usePublishFlow.ts';
import type { ChecklistItem } from '../model/checklist.ts';
import EditorDialog from './EditorDialog.vue';
import PrototypeNote from './PrototypeNote.vue';
import SwitchField from './SwitchField.vue';

const props = defineProps<{ flow: PublishFlow }>();
const { t } = useI18n();
const { draft, registry } = useEditorContext();
const scheduleOn = props.flow.scheduleOn;
const scheduleLocal = props.flow.scheduleLocal;

const icons = { pass: CircleCheck, warn: TriangleAlert, fail: CircleX, info: Info } as const;

const cover = computed(() => {
  const id = draft.form.coverMediaId;
  const variants = id ? [...(registry.refs.value[id]?.variants ?? [])] : [];
  return variants.sort((a, b) => a.width - b.width)[0]?.url;
});

function message(item: ChecklistItem): string {
  if (item.id === 'protection') {
    return t(`adminEditor.checklist.protection.${draft.form.protected ? 'on' : 'off'}`);
  }
  return t(`adminEditor.checklist.${item.id}.${item.level}`, { n: item.count ?? 0 });
}

const scheduling = computed(() => props.flow.scheduleOn.value);
const confirmLabel = computed(() =>
  scheduling.value ? t('adminEditor.publish.confirmSchedule') : t('adminEditor.publish.confirm'),
);
const pending = computed(() => props.flow.phase.value === 'checking');
</script>

<template>
  <EditorDialog
    :open="flow.open.value"
    :title="scheduling ? t('adminEditor.publish.titleSchedule') : t('adminEditor.publish.title')"
    :width="520"
    @close="flow.close()"
  >
    <div class="ed-publish__head">
      <img v-if="cover" class="ed-publish__cover" :src="cover" alt="" />
      <p class="ed-publish__name" dir="auto">
        {{ draft.form.title || t('adminEditor.page.untitled') }}
      </p>
    </div>

    <p v-if="pending" class="ed-hint" role="status">
      <LoaderCircle class="ed-spin" :size="14" :stroke-width="ICON_STROKE" aria-hidden="true" />
      {{ t('adminEditor.publish.checking') }}
    </p>
    <ul class="ed-checklist" :aria-label="t('adminEditor.publish.checklist')">
      <li
        v-for="item in flow.checklist.value"
        :key="item.id"
        class="ed-checklist__item"
        :class="`is-${item.level}`"
        :data-check="item.id"
        :data-level="item.level"
      >
        <component
          :is="icons[item.level]"
          :size="18"
          :stroke-width="ICON_STROKE"
          aria-hidden="true"
        />
        <span>
          <span class="ag-visually-hidden"
            >{{ t(`adminEditor.publish.level.${item.level}`) }}:
          </span>
          {{ message(item) }}
        </span>
      </li>
    </ul>

    <div class="ed-publish__schedule">
      <SwitchField
        v-model="scheduleOn"
        :label="t('adminEditor.publish.schedule')"
        :description="t('adminEditor.publish.scheduleHint')"
      />
      <label v-if="scheduling" class="ed-field">
        <span class="ed-field__label">{{ t('adminEditor.publish.scheduleAt') }}</span>
        <input
          v-model="scheduleLocal"
          class="ed-input"
          type="datetime-local"
          :aria-invalid="flow.scheduleInvalid.value"
        />
      </label>
      <p v-if="scheduling && flow.scheduleInvalid.value" class="ed-error" role="alert">
        {{ t('adminEditor.publish.scheduleInvalid') }}
      </p>
    </div>

    <p v-if="flow.error.value" class="ed-error ed-publish__error" role="alert">
      {{ t(`adminEditor.publish.error.${flow.error.value.code}`) }}
    </p>

    <PrototypeNote :text="t('adminEditor.prototype.publish')" />

    <template #footer>
      <span class="ed-dialog__spacer" />
      <AgButton variant="secondary" :disabled="flow.busy.value" @click="flow.close()">
        {{ t('adminEditor.publish.cancel') }}
      </AgButton>
      <AgButton
        :disabled="flow.blocked.value || pending"
        :loading="flow.phase.value === 'publishing'"
        @click="flow.confirm()"
      >
        {{ confirmLabel }}
      </AgButton>
    </template>
  </EditorDialog>
</template>
