import { computed, defineComponent, h, ref, type Component, type Plugin } from 'vue';
import { mount, type VueWrapper } from '@vue/test-utils';
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query';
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
    isEditor?: boolean;
    client?: ApiClient;
    /** Extra app plugins, for example a router for `RouterLink`. */
    plugins?: Plugin[];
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
        // Like the real page: archived patterns are read-only too.
        canEdit: computed(() => (context.canEdit ?? true) && !context.draft.readOnly.value),
        isEditor: context.isEditor ?? context.canEdit ?? true,
      });
      return () => h(component, props);
    },
  });
  return mount(Host, {
    global: {
      plugins: [
        createI18n(locale),
        [VueQueryPlugin, { queryClient: new QueryClient() }],
        ...(context.plugins ?? []),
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
