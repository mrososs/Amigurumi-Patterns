<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { CircleCheck, CircleX, Info, LoaderCircle, TriangleAlert } from '@lucide/vue';
import { ICON_STROKE } from '@amigurumi/design-tokens';
import { AgButton } from '@amigurumi/ui';
import { useEditorContext } from '../composables/context.ts';
import type { PublishFlow } from '../composables/usePublishFlow.ts';
import type { ChecklistItem } from '../model/checklist.ts';
import { deliveryUrl } from '../model/mediaMap.ts';
import EditorDialog from './EditorDialog.vue';
import PrototypeNote from './PrototypeNote.vue';
import SwitchField from './SwitchField.vue';

const props = defineProps<{ flow: PublishFlow }>();
const emit = defineEmits<{ goto: [blockId: string] }>();
const { t, te } = useI18n();
const { draft, registry } = useEditorContext();
const scheduleOn = props.flow.scheduleOn;
const scheduleLocal = props.flow.scheduleLocal;

const icons = { pass: CircleCheck, warn: TriangleAlert, fail: CircleX, info: Info } as const;

const cover = computed(() => {
  const id = draft.form.coverMediaId;
  return id ? deliveryUrl(registry.refs.value[id]?.variants, 0) : null;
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
const licenceAck = props.flow.licenceAck;

function mediaName(id: string): string {
  return registry.assets.value[id]?.fileName ?? id.slice(0, 8);
}

/** Server details for a refused publish, in words. Unknown paths keep the server's own text as a diagnostic. */
function detailText(detail: { path: string; message: string }): string {
  if (detail.path === 'media') {
    const match = /^(\S+) licence is (\S+)$/u.exec(detail.message);
    const status = match?.[2];
    if (match?.[1] && status) {
      const label = te(`adminEditor.license.${status}`)
        ? t(`adminEditor.license.${status}`)
        : status;
      return t('adminEditor.publish.detail.media', { name: mediaName(match[1]), status: label });
    }
  }
  if (detail.path === 'coverMediaId') return t('adminEditor.publish.detail.cover');
  if (detail.path === 'summary') return t('adminEditor.publish.detail.summary');
  return `${detail.path}: ${detail.message}`;
}

const errorText = computed(() => {
  const error = props.flow.error.value;
  if (!error) return '';
  if (error.code === 'failed') return t(`errors.${error.apiCode ?? 'unknown'}`);
  if (error.code === 'not_saved' && error.apiCode) return t(`errors.${error.apiCode}`);
  return t(`adminEditor.publish.error.${error.code}`);
});

const serverRows = computed(() => {
  const server = props.flow.server.value;
  if (!server || server.valid) return [];
  const issues = server.issues ?? [];
  return issues.length > 0
    ? issues.map((issue) => ({
        key: `${issue.code}-${issue.blockId ?? issue.path}`,
        text: t(`adminEditor.issues.${issue.code}`),
        blockId: issue.blockId,
      }))
    : server.errors.map((e) => ({ key: e.path, text: `${e.path}: ${e.message}`, blockId: null }));
});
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
          <ul v-if="item.media?.length" class="ed-checklist__media">
            <li v-for="m in item.media" :key="m.id" :data-media="m.id" dir="auto">
              <bdi>{{ mediaName(m.id) }}</bdi>
              <span class="ed-checklist__state">{{ t(`adminEditor.license.${m.state}`) }}</span>
            </li>
          </ul>
          <ul v-if="item.id === 'server' && item.level === 'fail'" class="ed-checklist__media">
            <li v-for="row in serverRows" :key="row.key">
              {{ row.text }}
              <button
                v-if="row.blockId"
                class="ed-link-btn"
                type="button"
                @click="emit('goto', row.blockId)"
              >
                {{ t('adminEditor.validation.goto') }}
              </button>
            </li>
          </ul>
        </span>
      </li>
    </ul>

    <p v-if="flow.lookup.value === 'loading' && !pending" class="ed-hint" role="status">
      {{ t('adminEditor.publish.lookingUp') }}
    </p>
    <p v-if="flow.lookup.value === 'failed'" class="ed-error ed-publish__error" role="alert">
      {{ t('adminEditor.publish.lookupFailed') }}
      <AgButton size="sm" variant="secondary" @click="flow.recheck()">{{
        t('actions.retry')
      }}</AgButton>
    </p>
    <p v-if="flow.serverFailed.value" class="ed-error ed-publish__error" role="alert">
      {{ t('adminEditor.publish.serverFailed') }}
      <AgButton size="sm" variant="secondary" @click="flow.recheck()">{{
        t('actions.retry')
      }}</AgButton>
    </p>

    <label v-if="flow.licenceWarning.value" class="ed-ack">
      <input v-model="licenceAck" type="checkbox" />
      <span>{{ t('adminEditor.publish.ack') }}</span>
    </label>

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

    <div v-if="flow.error.value" class="ed-error ed-publish__error" role="alert">
      <p>{{ errorText }}</p>
      <ul v-if="flow.error.value.details.length" class="ed-checklist__media">
        <li v-for="(detail, index) in flow.error.value.details" :key="index">
          {{ detailText(detail) }}
        </li>
      </ul>
      <AgButton
        v-if="flow.error.value.code !== 'content_unsafe'"
        size="sm"
        variant="secondary"
        @click="flow.confirm()"
      >
        {{ t('actions.retry') }}
      </AgButton>
    </div>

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
