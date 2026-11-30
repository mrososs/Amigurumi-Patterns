<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { Pencil, Plus, X } from '@lucide/vue';
import type { Tag } from '@amigurumi/contracts';
import { AgButton, AgChip } from '@amigurumi/ui';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import { useFormat } from '../../../shared/composables/useFormat.ts';
import FormField from '../../../shared/ui/FormField.vue';
import {
  emptyTagForm,
  slugify,
  tagInput,
  tagToForm,
  validateTag,
  type FieldErrors,
  type TagField,
  type TagForm,
} from '../model.ts';

const props = defineProps<{
  tags: readonly Tag[];
  canEdit: boolean;
  saving: boolean;
  /** Persists the tag. Resolves with an error message, or null on success. */
  save: (id: string | null, body: ReturnType<typeof tagInput>) => Promise<string | null>;
}>();
const emit = defineEmits<{ delete: [tag: Tag] }>();

const { t } = useI18n();
const fmt = useFormat();

const editing = ref<{ id: string | null; form: TagForm } | null>(null);
const errors = ref<FieldErrors<TagField>>({});
const formError = ref<string | null>(null);

function start(tag: Tag | null) {
  errors.value = {};
  formError.value = null;
  editing.value = { id: tag?.id ?? null, form: tag ? tagToForm(tag) : emptyTagForm() };
}
function setField(field: TagField, value: string) {
  const current = editing.value;
  if (!current) return;
  const form = { ...current.form, [field]: value };
  if (field === 'nameEn' && !current.id) form.slug = slugify(value);
  editing.value = { id: current.id, form };
}
async function submit() {
  const current = editing.value;
  if (!current) return;
  errors.value = validateTag(current.form);
  if (Object.keys(errors.value).length > 0) return;
  const failure = await props.save(current.id, tagInput(current.form));
  if (failure) formError.value = failure;
  else editing.value = null;
}
const text = (event: Event) => (event.target as HTMLInputElement).value;
const tagName = (tag: Tag) => tag.name[fmt.locale.value];
</script>

<template>
  <section class="adm-card" aria-labelledby="tags-title">
    <div class="adm-card__head">
      <div>
        <h2 id="tags-title" class="adm-card__title">{{ t('adminMisc.categories.tags.title') }}</h2>
        <p class="adm-card__sub">{{ t('adminMisc.categories.tags.subtitle') }}</p>
      </div>
      <AgButton v-if="canEdit" variant="secondary" size="sm" @click="start(null)">
        <Plus :size="iconSizes.inline" :stroke-width="ICON_STROKE" aria-hidden="true" />
        {{ t('adminMisc.categories.tags.add') }}
      </AgButton>
    </div>

    <p v-if="tags.length === 0" class="adm-muted">{{ t('adminMisc.categories.tags.empty') }}</p>
    <ul v-else class="tags">
      <li v-for="tag in tags" :key="tag.id" class="tag">
        <AgChip as="span"
          >#{{ tagName(tag) }} <b>{{ fmt.number(tag.patternCount) }}</b></AgChip
        >
        <template v-if="canEdit">
          <button
            type="button"
            class="adm-icon-btn"
            :aria-label="t('adminMisc.categories.tags.edit', { name: tagName(tag) })"
            @click="start(tag)"
          >
            <Pencil :size="iconSizes.inline" :stroke-width="ICON_STROKE" />
          </button>
          <button
            type="button"
            class="adm-icon-btn adm-icon-btn--danger"
            :aria-label="t('adminMisc.categories.tags.delete', { name: tagName(tag) })"
            @click="emit('delete', tag)"
          >
            <X :size="iconSizes.inline" :stroke-width="ICON_STROKE" />
          </button>
        </template>
      </li>
    </ul>

    <form v-if="editing" class="adm-stack tagform" novalidate @submit.prevent="submit">
      <div class="adm-grid-2">
        <FormField
          :label="t('adminMisc.categories.tags.nameEn')"
          :error="errors.nameEn ? t('adminShell.form.required') : null"
        >
          <template #default="{ id, describedby, invalid }">
            <input
              :id="id"
              class="adm-input"
              lang="en"
              dir="ltr"
              maxlength="200"
              :value="editing.form.nameEn"
              :aria-describedby="describedby"
              :aria-invalid="invalid"
              @input="setField('nameEn', text($event))"
            />
          </template>
        </FormField>
        <FormField
          :label="t('adminMisc.categories.tags.nameAr')"
          :error="errors.nameAr ? t('adminShell.form.required') : null"
        >
          <template #default="{ id, describedby, invalid }">
            <input
              :id="id"
              class="adm-input"
              lang="ar"
              dir="rtl"
              maxlength="200"
              :value="editing.form.nameAr"
              :aria-describedby="describedby"
              :aria-invalid="invalid"
              @input="setField('nameAr', text($event))"
            />
          </template>
        </FormField>
      </div>
      <FormField
        :label="t('adminMisc.categories.tags.slug')"
        :hint="t('adminMisc.categories.form.slugHint')"
        :error="errors.slug ? t('adminShell.form.checkFields') : null"
      >
        <template #default="{ id, describedby, invalid }">
          <input
            :id="id"
            class="adm-input adm-input--ltr"
            dir="ltr"
            maxlength="120"
            :value="editing.form.slug"
            :aria-describedby="describedby"
            :aria-invalid="invalid"
            @input="setField('slug', text($event))"
          />
        </template>
      </FormField>
      <p v-if="formError" class="adm-error" role="alert">{{ formError }}</p>
      <div class="adm-row">
        <AgButton type="submit" class="adm-btn" :loading="saving">{{ t('actions.save') }}</AgButton>
        <AgButton variant="secondary" class="adm-btn" @click="editing = null">{{
          t('actions.cancel')
        }}</AgButton>
      </div>
    </form>
  </section>
</template>

<style scoped>
.tags {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 14px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.tag {
  display: inline-flex;
  align-items: center;
  gap: 2px;
}
.tagform {
  margin-block-start: var(--ag-space-4);
  padding-block-start: var(--ag-space-4);
  border-block-start: 1px solid var(--ag-line);
}
</style>
