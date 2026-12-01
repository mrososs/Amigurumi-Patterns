import { useBackClosable } from '../../../shared/components/useBackClosable.ts';

/**
 * Android Back in the reader closes the temporary things first: the search marks, then the selection toolbar (and its
 * text selection). Sheets are `ion-modal`s, which the Back handler closes by itself. Only after both are gone does Back
 * leave the page, through the same router path as the top bar's back arrow, so `ionViewWillLeave` flushes progress and
 * preferences and stops the voice.
 */
export function useReaderBack(
  actions: { toolbar: { value: unknown }; dismiss: () => void },
  search: { marksActive: { value: boolean }; clearMarks: () => void },
): void {
  useBackClosable(() => search.marksActive.value, search.clearMarks, { page: true });
  useBackClosable(() => actions.toolbar.value !== null, actions.dismiss, { page: true });
}
