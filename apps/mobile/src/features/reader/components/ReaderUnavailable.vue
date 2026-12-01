<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { AgButton, StatePanel } from '@amigurumi/ui';

/**
 * "This pattern is no longer available": the API answered 404 (unpublished, archived or removed). Reached from the
 * library, a notes link or a deep link. It explains, keeps the reader's notes reachable, and offers to remove the
 * pattern from the saved list where that is possible.
 */
defineProps<{ signedIn: boolean; saved: boolean }>();
const emit = defineEmits<{ back: []; notes: []; removeSaved: [] }>();
const { t } = useI18n();
</script>

<template>
  <StatePanel :title="t('reader.states.notFoundTitle')" :body="t('reader.states.notFoundBody')">
    <div class="ag-unavail">
      <AgButton variant="secondary" @click="emit('back')">{{
        t('reader.states.backHome')
      }}</AgButton>
      <AgButton v-if="signedIn" variant="ghost" @click="emit('notes')">
        {{ t('reader.states.viewNotes') }}
      </AgButton>
      <AgButton v-if="signedIn && saved" variant="ghost" @click="emit('removeSaved')">
        {{ t('reader.states.removeFromLibrary') }}
      </AgButton>
    </div>
  </StatePanel>
</template>

<style scoped>
.ag-unavail {
  display: flex;
  flex-direction: column;
  gap: 8px;
  align-items: stretch;
}
</style>
