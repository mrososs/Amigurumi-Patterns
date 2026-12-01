<script setup lang="ts">
import { computed, useId } from 'vue';
import { useI18n } from 'vue-i18n';
import { Bell } from '@lucide/vue';
import type { NotebookReminder } from '@amigurumi/contracts';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import { AgSwitch } from '@amigurumi/ui';
import { addDays, todayIso } from '../lib/model.ts';
import '../notebook.css';

/**
 * One-off reminder: a date, a time and the device time zone. It is saved on the note; the server mirrors it into the
 * same reminders list as the Library reminders (no second notification system), and delivery is a device matter,
 * which the hint says.
 */
const model = defineModel<NotebookReminder | null>({ required: true });
const props = defineProps<{ dueDate: string | null; error?: string | undefined }>();
const { t } = useI18n();
const id = useId();

const enabled = computed({
  get: () => model.value !== null,
  set: (on: boolean) => {
    if (!on) {
      model.value = null;
      return;
    }
    model.value = {
      date: props.dueDate ?? addDays(todayIso(), 1),
      time: '09:00',
      timezone: deviceTimezone(),
    };
  },
});

function deviceTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

function update(field: 'date' | 'time', event: Event): void {
  const current = model.value;
  if (!current) return;
  model.value = { ...current, [field]: (event.target as HTMLInputElement).value };
}
</script>

<template>
  <div class="nb-reminder">
    <div class="nb-reminder__head">
      <Bell :size="iconSizes.default" :stroke-width="ICON_STROKE" aria-hidden="true" />
      <AgSwitch
        v-model="enabled"
        :label="t('notebook.editor.reminderToggle')"
        data-testid="reminder-toggle"
      />
    </div>
    <template v-if="model">
      <div class="nb-reminder__inputs">
        <label class="nb-reminder__field">
          <span class="nb-label">{{ t('notebook.editor.reminderDate') }}</span>
          <input
            class="nb-native"
            type="date"
            :value="model.date"
            data-testid="reminder-date"
            :aria-invalid="error ? 'true' : undefined"
            :aria-describedby="error ? `${id}-error` : undefined"
            @input="update('date', $event)"
          />
        </label>
        <label class="nb-reminder__field">
          <span class="nb-label">{{ t('notebook.editor.reminderTime') }}</span>
          <input
            class="nb-native"
            type="time"
            :value="model.time"
            data-testid="reminder-time"
            :aria-invalid="error ? 'true' : undefined"
            @input="update('time', $event)"
          />
        </label>
      </div>
      <p v-if="error" :id="`${id}-error`" class="nb-error" role="alert">{{ error }}</p>
    </template>
    <p class="nb-reminder__hint" data-testid="reminder-hint">
      {{ t('notebook.editor.reminderHint') }}
    </p>
  </div>
</template>

<style scoped>
.nb-reminder {
  display: flex;
  flex-direction: column;
  gap: var(--ag-space-2);
  padding: var(--ag-space-3);
  border: 1px solid var(--ag-line);
  border-radius: var(--ag-radius-lg);
  background: var(--ag-surf);
}
.nb-reminder__head {
  display: flex;
  align-items: center;
  gap: var(--ag-space-3);
  min-block-size: var(--ag-target);
  color: var(--ag-ink);
}
.nb-reminder__inputs {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(132px, 1fr));
  gap: var(--ag-space-3);
}
.nb-reminder__field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.nb-reminder__hint {
  margin: 0;
  color: var(--ag-mut);
  font-size: 12.5px;
  line-height: 1.5;
}
</style>
