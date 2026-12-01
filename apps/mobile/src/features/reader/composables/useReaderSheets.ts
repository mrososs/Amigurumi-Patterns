import { nextTick, ref, type Ref } from 'vue';
import type { ReadingSettings } from '@amigurumi/design-tokens';
import { usePreferencesStore } from '../../../stores/preferences.ts';

export type ReaderSheet = 'toc' | 'appearance' | null;

/** What the sheets need from the rest of the reader: search results to jump to, the scroller, and the prefs sync. */
interface SheetDeps {
  search: { choose: (index: number) => boolean; clearMarks: () => void };
  scroll: { jumpToBlock: (id: string, smooth: boolean) => unknown };
  prefsSync: { flush: () => void };
}

/** The contents and appearance sheets of the reader: which one is open, and what choosing something in them does. */
export function useReaderSheets({ search, scroll, prefsSync }: SheetDeps) {
  const preferences = usePreferencesStore();
  const sheet: Ref<ReaderSheet> = ref(null);

  async function chooseHit(index: number): Promise<void> {
    sheet.value = null;
    await nextTick();
    if (!search.choose(index)) search.clearMarks();
  }
  function jumpToHeading(id: string): void {
    sheet.value = null;
    void nextTick(() => scroll.jumpToBlock(id, true));
  }
  function changeAppearance(patch: Partial<ReadingSettings>): void {
    if (patch.theme) preferences.setTheme(patch.theme);
    if (patch.fontSize) preferences.setFontSize(patch.fontSize);
    if (patch.lineSpacing) preferences.setLineSpacing(patch.lineSpacing);
  }
  function closeAppearance(): void {
    sheet.value = null;
    prefsSync.flush();
  }

  return { sheet, chooseHit, jumpToHeading, changeAppearance, closeAppearance };
}
