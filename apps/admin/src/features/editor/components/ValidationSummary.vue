<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { CircleCheck, TriangleAlert } from '@lucide/vue';
import { ICON_STROKE } from '@amigurumi/design-tokens';
import type { ArticleCheck, ArticleIssue } from '../model/issues.ts';

const props = defineProps<{
  check: ArticleCheck;
  /** Problems the server reported for the last save (path mapped to a block where possible). */
  extra?: readonly ArticleIssue[];
  /** Plain-text label of a block, for the "go to" button. */
  describe: (blockId: string) => string;
}>();
const emit = defineEmits<{ goto: [blockId: string] }>();
const { t } = useI18n();

const issues = computed<readonly ArticleIssue[]>(() => [
  ...(props.check.valid ? [] : props.check.issues),
  ...(props.extra ?? []),
]);
</script>

<template>
  <section
    class="ed-validation"
    :class="issues.length ? 'is-invalid' : 'is-valid'"
    :aria-label="t('adminEditor.validation.title')"
  >
    <p class="ed-validation__head" role="status">
      <component
        :is="issues.length ? TriangleAlert : CircleCheck"
        :size="16"
        :stroke-width="ICON_STROKE"
        aria-hidden="true"
      />
      <span v-if="issues.length === 0">{{ t('adminEditor.validation.valid') }}</span>
      <span v-else>{{ t('adminEditor.validation.invalid', { n: issues.length }) }}</span>
    </p>
    <ul v-if="issues.length" class="ed-validation__list">
      <li v-for="(issue, index) in issues" :key="index">
        <span>{{ t(`adminEditor.issues.${issue.code}`) }}</span>
        <button
          v-if="issue.blockId"
          class="ed-link-btn"
          type="button"
          @click="emit('goto', issue.blockId)"
        >
          {{ t('adminEditor.validation.goto') }}
          <bdi v-if="describe(issue.blockId)" class="ed-validation__snippet">
            {{ describe(issue.blockId) }}
          </bdi>
        </button>
      </li>
    </ul>
  </section>
</template>
