import { reactive } from 'vue';
import { useI18n } from 'vue-i18n';
import type { FormField } from '../model/form.ts';
import { useEditorContext } from './context.ts';

/** Field error messages, shown once a field was left or a save was attempted. */
export function useFieldErrors() {
  const { draft } = useEditorContext();
  const { t } = useI18n();
  const touched = reactive(new Set<FormField>());

  function errorFor(field: FormField): string | null {
    if (!draft.showFormErrors.value && !touched.has(field)) return null;
    const issue = draft.formIssues.value.find((i) => i.field === field);
    return issue ? t(`adminEditor.errors.${issue.code}`) : null;
  }

  function touch(field: FormField) {
    touched.add(field);
  }

  return { errorFor, touch };
}
