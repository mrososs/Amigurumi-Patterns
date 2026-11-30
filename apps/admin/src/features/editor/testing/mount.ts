import { defineComponent, h, ref, type Component } from 'vue';
import { mount, type VueWrapper } from '@vue/test-utils';
import { provideApiClient, type ApiClient } from '@amigurumi/api-client';
import { createAppI18n } from '@amigurumi/localization';
import { createFakeApi } from './fakeTransport.ts';
import { provideEditorContext } from '../composables/context.ts';
import { createMediaRegistry, type MediaRegistry } from '../composables/useMediaCatalog.ts';
import type { PatternDraft } from '../composables/usePatternDraft.ts';

export function createI18n(locale: 'ar' | 'en' = 'en') {
  return createAppI18n(locale);
}

/** Mounts a component inside the editor context, with i18n installed and teleports rendered in place. */
export function mountWithContext(
  component: Component,
  props: Record<string, unknown>,
  context: {
    draft: PatternDraft;
    registry?: MediaRegistry;
    canEdit?: boolean;
    client?: ApiClient;
  },
  locale: 'ar' | 'en' = 'en',
): VueWrapper {
  const registry = context.registry ?? createMediaRegistry();
  const Host = defineComponent({
    setup() {
      provideEditorContext({
        draft: context.draft,
        registry,
        categories: ref([]),
        tags: ref([]),
        uiLocale: ref(locale),
        canEdit: context.canEdit ?? true,
      });
      return () => h(component, props);
    },
  });
  return mount(Host, {
    global: {
      plugins: [
        createI18n(locale),
        {
          install: (app) => {
            provideApiClient(app, context.client ?? createFakeApi().client);
          },
        },
      ],
      stubs: { teleport: true },
    },
  });
}
