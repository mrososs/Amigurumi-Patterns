<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { AgButton, AgChip } from '@amigurumi/ui';
import type { Difficulty } from '@amigurumi/contracts';
import { useEditorContext } from '../composables/context.ts';
import { useFieldErrors } from '../composables/useFieldErrors.ts';
import { slugify } from '../model/slug.ts';
import CreditsFields from './CreditsFields.vue';
import FormField from './FormField.vue';
import SegmentedControl from './SegmentedControl.vue';
import SwitchField from './SwitchField.vue';

const { t } = useI18n();
const { draft, categories, tags, uiLocale, canEdit } = useEditorContext();
const { errorFor, touch } = useFieldErrors();
const form = draft.form;

const difficulties: readonly Difficulty[] = ['beginner', 'easy', 'intermediate', 'advanced'];
const MAX_TAGS = 12;

const slugSuggestion = computed(() => slugify(form.title));
const slugFollowsTitle = computed(() => !form.slugTouched);

function onSlugInput(event: Event) {
  if (event.target instanceof HTMLInputElement) {
    form.slugTouched = true;
    form.slug = event.target.value;
  }
}
function followTitle() {
  form.slugTouched = false;
  form.slug = slugSuggestion.value;
}

function toggleTag(id: string) {
  const index = form.tagIds.indexOf(id);
  if (index >= 0) form.tagIds.splice(index, 1);
  else if (form.tagIds.length < MAX_TAGS) form.tagIds.push(id);
}

const summaryCounter = computed(() => `${form.summary.length} / 400`);
</script>

<template>
  <div class="ed-meta">
    <section class="ed-meta__section" aria-labelledby="meta-publishing">
      <h3 id="meta-publishing" class="ed-meta__title">{{ t('adminEditor.meta.details') }}</h3>
      <FormField
        :label="t('adminEditor.meta.slug')"
        :hint="slugFollowsTitle ? t('adminEditor.meta.slugAuto') : t('adminEditor.meta.slugHint')"
        :error="errorFor('slug')"
        required
      >
        <template #default="{ id, describedBy, invalid }">
          <input
            :id="id"
            class="ed-input"
            type="text"
            dir="auto"
            :value="form.slug"
            :disabled="!canEdit"
            :aria-invalid="invalid"
            :aria-describedby="describedBy"
            @input="onSlugInput"
            @blur="touch('slug')"
          />
        </template>
      </FormField>
      <AgButton
        v-if="canEdit && !slugFollowsTitle && slugSuggestion && slugSuggestion !== form.slug"
        size="sm"
        variant="ghost"
        @click="followTitle"
      >
        {{ t('adminEditor.meta.slugFromTitle') }}
      </AgButton>

      <SwitchField
        v-model="form.protected"
        :disabled="!canEdit"
        :label="t('adminEditor.meta.protect')"
        :description="t('adminEditor.meta.protectHint')"
      />
    </section>

    <section class="ed-meta__section" aria-labelledby="meta-language">
      <h3 id="meta-language" class="ed-meta__title">{{ t('adminEditor.meta.language') }}</h3>
      <SegmentedControl
        v-model="form.locale"
        :disabled="!canEdit"
        :label="t('adminEditor.meta.articleLanguage')"
        :options="[
          { value: 'ar', label: 'العربية', dir: 'rtl' },
          { value: 'en', label: 'English', dir: 'ltr' },
        ]"
      />
      <FormField :label="t('adminEditor.meta.category')" required :error="errorFor('categoryId')">
        <template #default="{ id, describedBy, invalid }">
          <select
            :id="id"
            v-model="form.categoryId"
            class="ed-input"
            :disabled="!canEdit"
            :aria-invalid="invalid"
            :aria-describedby="describedBy"
            @blur="touch('categoryId')"
          >
            <option value="" disabled>{{ t('adminEditor.meta.categoryPlaceholder') }}</option>
            <option v-for="category in categories" :key="category.id" :value="category.id">
              {{ category.name[uiLocale] }}
            </option>
          </select>
        </template>
      </FormField>
      <FormField :label="t('adminEditor.meta.difficulty')">
        <template #default="{ id }">
          <select :id="id" v-model="form.difficulty" class="ed-input" :disabled="!canEdit">
            <option v-for="level in difficulties" :key="level" :value="level">
              {{ t(`difficulty.${level}`) }}
            </option>
          </select>
        </template>
      </FormField>
      <fieldset class="ed-fieldset">
        <legend class="ed-field__label">
          {{ t('adminEditor.meta.tags') }}
          <span class="ed-field__counter">{{ form.tagIds.length }} / {{ MAX_TAGS }}</span>
        </legend>
        <div class="ed-chips">
          <AgChip
            v-for="tag in tags"
            :key="tag.id"
            :selected="form.tagIds.includes(tag.id)"
            :disabled="!canEdit"
            @click="toggleTag(tag.id)"
          >
            {{ tag.name[uiLocale] }}
          </AgChip>
        </div>
      </fieldset>
    </section>

    <section class="ed-meta__section" aria-labelledby="meta-credits">
      <h3 id="meta-credits" class="ed-meta__title">{{ t('adminEditor.meta.credits') }}</h3>
      <CreditsFields />
    </section>

    <section class="ed-meta__section" aria-labelledby="meta-summary">
      <h3 id="meta-summary" class="ed-meta__title">{{ t('adminEditor.meta.summaryTitle') }}</h3>
      <FormField
        :label="t('adminEditor.meta.summary')"
        :counter="summaryCounter"
        :error="errorFor('summary')"
      >
        <template #default="{ id, describedBy, invalid }">
          <textarea
            :id="id"
            v-model="form.summary"
            class="ed-input ed-textarea"
            rows="4"
            maxlength="400"
            dir="auto"
            :disabled="!canEdit"
            :aria-invalid="invalid"
            :aria-describedby="describedBy"
            @blur="touch('summary')"
          />
        </template>
      </FormField>
    </section>
  </div>
</template>
