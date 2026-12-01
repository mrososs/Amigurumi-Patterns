<script setup lang="ts">
import { useId } from 'vue';
import { Camera } from '@lucide/vue';
import { ICON_STROKE } from '@amigurumi/design-tokens';
import UserAvatar from '../../../shared/components/UserAvatar.vue';
import { useLocale } from '../../../shared/components/useLocale.ts';
import { AVATAR_ACCEPT } from '../composables/useAvatar.ts';

/**
 * Avatar with "Change photo" / "Remove photo". The file chooser is a real `<input type="file">` behind a styled
 * label (no camera plugin yet). Everything is disabled while an upload or removal is running.
 */
const props = defineProps<{
  url: string | null;
  name: string;
  busy: 'upload' | 'remove' | null;
  problem: string;
  canRemove: boolean;
}>();
const emit = defineEmits<{ choose: [file: File]; remove: [] }>();
const { t } = useLocale();
const inputId = useId();

function onChange(event: Event): void {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  // Let the same file be chosen again after a failure.
  input.value = '';
  if (file && !props.busy) emit('choose', file);
}
</script>

<template>
  <div class="mb-picker" :aria-busy="busy !== null">
    <span class="mb-picker__avatar">
      <UserAvatar :url="url" :name="name" :size="96" />
      <label class="mb-picker__camera" :for="inputId" :class="{ 'is-disabled': busy !== null }">
        <Camera :size="16" :stroke-width="ICON_STROKE" aria-hidden="true" />
        <span class="mb-sr-only">{{ t('profile.editProfile.changePhoto') }}</span>
      </label>
    </span>
    <input
      :id="inputId"
      class="mb-picker__input"
      type="file"
      :accept="AVATAR_ACCEPT"
      :disabled="busy !== null"
      data-testid="avatar-input"
      @change="onChange"
    />
    <div class="mb-picker__actions">
      <label class="mb-picker__link" :for="inputId" :class="{ 'is-disabled': busy !== null }">
        {{
          busy === 'upload' ? t('profile.avatar.uploading') : t('profile.editProfile.changePhoto')
        }}
      </label>
      <button
        v-if="canRemove"
        type="button"
        class="mb-picker__link mb-picker__link--danger"
        :disabled="busy !== null"
        data-testid="avatar-remove"
        @click="emit('remove')"
      >
        {{
          busy === 'remove' ? t('profile.avatar.removing') : t('profile.editProfile.removePhoto')
        }}
      </button>
    </div>
    <p class="mb-picker__hint">{{ t('profile.avatar.hint') }}</p>
    <p v-if="problem" class="mb-picker__problem" role="alert" data-testid="avatar-problem">
      {{ t(problem) }}
    </p>
  </div>
</template>

<style>
.mb-picker {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  margin-block: 8px 6px;
}
.mb-picker__avatar {
  position: relative;
  display: inline-flex;
}
.mb-picker__camera {
  position: absolute;
  inset-block-end: 0;
  inset-inline-end: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  inline-size: 36px;
  block-size: 36px;
  border: 3px solid var(--ag-bg);
  border-radius: 18px;
  background: var(--ag-pri);
  color: var(--ag-onpri);
  cursor: pointer;
}
/* 48px target around the 36px button */
.mb-picker__camera::after {
  content: '';
  position: absolute;
  inset: -6px;
}
.mb-picker__input {
  position: absolute;
  inline-size: 1px;
  block-size: 1px;
  opacity: 0;
  pointer-events: none;
}
.mb-picker__input:focus-visible ~ .mb-picker__actions .mb-picker__link:first-child {
  outline: 3px solid var(--ag-pri);
  outline-offset: 2px;
}
.mb-picker__actions {
  display: flex;
  align-items: center;
  gap: 4px;
}
.mb-picker__link {
  display: inline-flex;
  align-items: center;
  min-block-size: var(--ag-target);
  padding: 0 12px;
  border: 0;
  background: transparent;
  color: var(--ag-pri-d);
  font: inherit;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
}
.mb-picker__link--danger {
  color: var(--ag-error);
}
.mb-picker__link:disabled,
.mb-picker__link.is-disabled,
.mb-picker__camera.is-disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.mb-picker__hint {
  margin: 0;
  font-size: 12px;
  color: var(--ag-mut);
}
.mb-picker__problem {
  margin: 0;
  padding: 8px 12px;
  border-radius: var(--ag-radius-md);
  background: color-mix(in srgb, var(--ag-error) 12%, var(--ag-surf));
  color: var(--ag-error);
  font-size: 13px;
  font-weight: 600;
  text-align: center;
}
</style>
