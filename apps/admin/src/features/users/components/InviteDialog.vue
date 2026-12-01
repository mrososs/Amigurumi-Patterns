<script setup lang="ts">
import { reactive, ref, toRef, useId, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { AgButton } from '@amigurumi/ui';
import type { AdminRole } from '@amigurumi/contracts';
import { useFocusTrap } from '../../../shared/composables/useFocusTrap.ts';
import FormField from '../../../shared/ui/FormField.vue';
import type { InviteField, InviteForm } from '../composables/useAdminTeam.ts';

const props = defineProps<{
  open: boolean;
  errors: Partial<Record<InviteField, true>>;
  error: string | null;
  busy: boolean;
}>();
const emit = defineEmits<{ close: []; submit: [form: InviteForm] }>();

const { t } = useI18n();
const id = useId();
const panel = ref<HTMLElement | null>(null);
const form = reactive<InviteForm>({ displayName: '', email: '', role: 'editor' });

watch(
  () => props.open,
  (open) => {
    if (open) {
      form.displayName = '';
      form.email = '';
      form.role = 'editor';
    }
  },
);

function close() {
  if (!props.busy) emit('close');
}
useFocusTrap(panel, toRef(props, 'open'), { onEscape: close });

const ROLES: readonly AdminRole[] = ['owner', 'editor', 'analyst'];
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="inv-scrim" @mousedown.self="close">
      <form
        ref="panel"
        class="inv"
        role="dialog"
        aria-modal="true"
        :aria-labelledby="`${id}-title`"
        tabindex="-1"
        novalidate
        @submit.prevent="emit('submit', { ...form })"
      >
        <h2 :id="`${id}-title`" class="inv__title">{{ t('adminMisc.users.admins.form.title') }}</h2>
        <FormField
          :label="t('adminMisc.users.admins.form.name')"
          :error="errors.displayName ? t('adminShell.form.required') : null"
        >
          <template #default="{ id: fid, describedby, invalid }">
            <input
              :id="fid"
              v-model="form.displayName"
              class="adm-input"
              maxlength="80"
              autocomplete="off"
              :aria-describedby="describedby"
              :aria-invalid="invalid"
            />
          </template>
        </FormField>
        <FormField
          :label="t('adminMisc.users.admins.form.email')"
          :error="errors.email ? (error ?? t('adminMisc.login.invalidEmail')) : null"
        >
          <template #default="{ id: fid, describedby, invalid }">
            <input
              :id="fid"
              v-model="form.email"
              class="adm-input adm-input--ltr"
              type="email"
              dir="ltr"
              maxlength="254"
              autocomplete="off"
              :aria-describedby="describedby"
              :aria-invalid="invalid"
            />
          </template>
        </FormField>
        <FormField
          :label="t('adminMisc.users.admins.form.role')"
          :hint="t(`adminShell.roleHint.${form.role}`)"
        >
          <template #default="{ id: fid, describedby }">
            <select
              :id="fid"
              v-model="form.role"
              class="adm-select-input"
              :aria-describedby="describedby"
            >
              <option v-for="role in ROLES" :key="role" :value="role">
                {{ t(`adminShell.roles.${role}`) }}
              </option>
            </select>
          </template>
        </FormField>
        <p v-if="error && !errors.email" class="adm-error" role="alert">{{ error }}</p>
        <div class="inv__actions">
          <AgButton variant="secondary" class="adm-btn" :disabled="busy" @click="close">
            {{ t('actions.cancel') }}
          </AgButton>
          <AgButton type="submit" class="adm-btn" :loading="busy">
            {{ t('adminMisc.users.admins.form.send') }}
          </AgButton>
        </div>
      </form>
    </div>
  </Teleport>
</template>

<style scoped>
.inv-scrim {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: var(--ag-space-4);
  background: rgba(43, 31, 30, 0.45);
}
.inv {
  display: grid;
  gap: var(--ag-space-4);
  inline-size: min(460px, 100%);
  max-block-size: 100%;
  overflow-y: auto;
  padding: 26px;
  border-radius: 20px;
  background: var(--ag-surf);
  color: var(--ag-ink);
  box-shadow: var(--ag-e3);
  font-family: var(--ag-font-ui);
}
.inv:focus {
  outline: none;
}
.inv__title {
  margin: 0;
  font-family: var(--ag-font-display);
  font-weight: 600;
  font-size: 21px;
}
.inv__actions {
  display: flex;
  justify-content: flex-end;
  gap: var(--ag-space-3);
}
</style>
