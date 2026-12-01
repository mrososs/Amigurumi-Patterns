import { createApp, defineComponent, h, type App } from 'vue';
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query';
import { createPinia, type Pinia } from 'pinia';
import {
  ApiClientError,
  createApiClient,
  provideApiClient,
  type ApiRequest,
  type ApiResponse,
  type Transport,
} from '@amigurumi/api-client';
import { createAppI18n } from '@amigurumi/localization';

/** Test helpers: mount a composable inside a real app with Pinia, TanStack Query, vue-i18n and a fake API transport. */

/** Return a response, `'network'` to simulate a lost connection, or nothing for a 404. */
export type FakeHandler = (request: ApiRequest) => ApiResponse | 'network' | undefined;

export function errorBody(code: string) {
  return { error: { code, message: code, requestId: 'req_test' } };
}

export function createFakeApi(handler: FakeHandler) {
  const requests: ApiRequest[] = [];
  const transport: Transport = (request) => {
    requests.push(request);
    const answer = handler(request);
    if (answer === 'network')
      return Promise.reject(new ApiClientError({ code: 'network', status: 0 }));
    return Promise.resolve(answer ?? { status: 404, body: errorBody('not_found') });
  };
  return { requests, transport };
}

export interface Harness<T> {
  result: T;
  app: App;
  pinia: Pinia;
  queryClient: QueryClient;
  unmount: () => void;
}

export function withApp<T>(
  setup: () => T,
  transport: Transport,
  locale: 'ar' | 'en' = 'en',
): Harness<T> {
  const pinia = createPinia();
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  let result: T | undefined;
  const Host = defineComponent({
    setup() {
      result = setup();
      return () => h('div');
    },
  });
  const app = createApp(Host);
  app.use(pinia);
  app.use(VueQueryPlugin, { queryClient });
  app.use(createAppI18n(locale));
  provideApiClient(app, createApiClient({ transport }));
  const root = document.createElement('div');
  document.body.append(root);
  app.mount(root);
  if (result === undefined) throw new Error('setup did not run');
  return {
    result,
    app,
    pinia,
    queryClient,
    unmount: () => {
      app.unmount();
      root.remove();
    },
  };
}
