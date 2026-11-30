import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useApiMutation, useApiQuery, useInvalidate } from '@amigurumi/api-client';
import type { AdPlacement, AdSlot } from '@amigurumi/contracts';
import { useErrorText } from '../../../shared/composables/useErrorText.ts';
import { useToast } from '../../../shared/composables/useToast.ts';
import {
  defaultPlacement,
  placementInput,
  placementToForm,
  validatePlacement,
  type PlacementField,
  type PlacementForm,
} from '../model.ts';

/** Placements per slot. Only owners may write; the API enforces the same rule. */
export function useAdPlacements() {
  const { t } = useI18n();
  const errorText = useErrorText();
  const toast = useToast();
  const invalidate = useInvalidate();

  const query = useApiQuery('adminListAdPlacements');
  // The contract types list items as unknown (generic list helper); the client validates them in development.
  const items = computed(() => (query.data.value?.items ?? []) as AdPlacement[]);
  const bySlot = computed(() => new Map(items.value.map((p) => [p.slot, p] as const)));

  const create = useApiMutation('adminCreateAdPlacement');
  const update = useApiMutation('adminUpdateAdPlacement');

  const editingSlot = ref<AdSlot | null>(null);
  const form = ref<PlacementForm | null>(null);
  const errors = ref<Partial<Record<PlacementField, true>>>({});
  const formError = ref<string | null>(null);

  function edit(slot: AdSlot) {
    const existing = bySlot.value.get(slot);
    editingSlot.value = slot;
    form.value = existing ? placementToForm(existing) : defaultPlacement(slot);
    errors.value = {};
    formError.value = null;
  }

  function close() {
    editingSlot.value = null;
    form.value = null;
  }

  async function save(): Promise<boolean> {
    const current = form.value;
    if (!current) return false;
    formError.value = null;
    errors.value = validatePlacement(current);
    if (Object.keys(errors.value).length > 0) return false;
    const existing = bySlot.value.get(current.slot);
    try {
      const body = placementInput(current);
      if (existing) await update.mutateAsync({ params: { id: existing.id }, body });
      else await create.mutateAsync({ body });
      toast.success(t('adminMisc.advertising.saved'));
      await invalidate('adminListAdPlacements');
      close();
      return true;
    } catch (failure) {
      formError.value = errorText(failure);
      return false;
    }
  }

  return {
    query,
    items,
    bySlot,
    editingSlot,
    form,
    errors,
    formError,
    saving: computed(() => create.isPending.value || update.isPending.value),
    edit,
    close,
    save,
  };
}
