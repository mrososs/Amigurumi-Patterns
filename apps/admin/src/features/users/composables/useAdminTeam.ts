import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  isApiClientError,
  useApiMutation,
  useApiQuery,
  useInvalidate,
} from '@amigurumi/api-client';
import { InviteAdminRequestSchema, type AdminRole, type AdminUser } from '@amigurumi/contracts';
import { useErrorText } from '../../../shared/composables/useErrorText.ts';
import { useToast } from '../../../shared/composables/useToast.ts';
import { useAdminSessionStore } from '../../../stores/session.ts';

export interface InviteForm {
  displayName: string;
  email: string;
  role: AdminRole;
}
export type InviteField = 'displayName' | 'email' | 'role';

/** The admin team (owners only): list, invite, change role, disable or enable. */
export function useAdminTeam() {
  const { t } = useI18n();
  const errorText = useErrorText();
  const toast = useToast();
  const invalidate = useInvalidate();
  const session = useAdminSessionStore();

  const query = useApiQuery('adminListAdmins', undefined, { enabled: session.isOwner });
  // The contract types list items as unknown (generic list helper); the client validates them in development.
  const items = computed(() => (query.data.value?.items ?? []) as AdminUser[]);

  const invite = useApiMutation('adminInviteAdmin');
  const update = useApiMutation('adminUpdateAdmin');

  const inviteErrors = ref<Partial<Record<InviteField, true>>>({});
  const inviteError = ref<string | null>(null);

  function validateInvite(form: InviteForm): boolean {
    inviteErrors.value = {};
    const parsed = InviteAdminRequestSchema.safeParse({
      email: form.email.trim(),
      displayName: form.displayName.trim(),
      role: form.role,
    });
    if (parsed.success) return true;
    for (const issue of parsed.error.issues) {
      const field = issue.path[0];
      if (field === 'email' || field === 'displayName' || field === 'role') {
        inviteErrors.value[field] = true;
      }
    }
    return false;
  }

  async function sendInvite(form: InviteForm): Promise<boolean> {
    inviteError.value = null;
    if (!validateInvite(form)) return false;
    try {
      await invite.mutateAsync({
        body: { email: form.email.trim(), displayName: form.displayName.trim(), role: form.role },
      });
      toast.success(t('adminMisc.users.admins.form.invited'));
      await invalidate('adminListAdmins');
      return true;
    } catch (failure) {
      if (isApiClientError(failure) && failure.code === 'conflict') {
        inviteErrors.value = { ...inviteErrors.value, email: true };
        inviteError.value = t('adminMisc.users.admins.form.emailTaken');
      } else {
        inviteError.value = errorText(failure);
      }
      return false;
    }
  }

  async function patch(
    admin: AdminUser,
    body: { role?: AdminRole; status?: 'active' | 'disabled' },
  ): Promise<boolean> {
    // Nobody can lock themselves out of the dashboard from the dashboard.
    if (admin.id === session.admin?.id) return false;
    try {
      await update.mutateAsync({ params: { id: admin.id }, body });
      toast.success(t('adminMisc.users.admins.updated'));
      await invalidate('adminListAdmins');
      return true;
    } catch (failure) {
      toast.error(errorText(failure));
      await invalidate('adminListAdmins');
      return false;
    }
  }

  return {
    query,
    items,
    inviteErrors,
    inviteError,
    inviting: invite.isPending,
    sendInvite,
    changeRole: (admin: AdminUser, role: AdminRole) => patch(admin, { role }),
    setStatus: (admin: AdminUser, status: 'active' | 'disabled') => patch(admin, { status }),
    updating: update.isPending,
  };
}
