import { inject, provide, type InjectionKey, type Ref } from 'vue';
import type { Category, Tag } from '@amigurumi/contracts';
import type { LocaleCode } from '@amigurumi/localization';
import type { MediaRegistry } from './useMediaCatalog.ts';
import type { PatternDraft } from './usePatternDraft.ts';

/** What the editor's sections share: the draft being edited and the lookup data around it. */
export interface EditorContext {
  draft: PatternDraft;
  registry: MediaRegistry;
  categories: Ref<readonly Category[]>;
  tags: Ref<readonly Tag[]>;
  /** Dashboard interface language (names of categories and tags follow it). */
  uiLocale: Ref<LocaleCode>;
  /** Owner / editor, and the pattern is not archived. Everyone else, and archived patterns, are read-only. */
  canEdit: Readonly<Ref<boolean>>;
  /** The signed-in role may change patterns at all (owner, editor); needed to offer "restore" on an archived one. */
  isEditor: boolean;
}

const KEY: InjectionKey<EditorContext> = Symbol('editor-context');

export function provideEditorContext(context: EditorContext): void {
  provide(KEY, context);
}

export function useEditorContext(): EditorContext {
  const context = inject(KEY);
  if (!context) throw new Error('Editor context is not provided');
  return context;
}
