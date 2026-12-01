import { createPinia, setActivePinia, type Pinia } from 'pinia';
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query';
import { createMemoryHistory, createRouter, type Router } from 'vue-router';
import { mount, type VueWrapper } from '@vue/test-utils';
import type { Component } from 'vue';
import {
  createApiClient,
  provideApiClient,
  type ApiClient,
  type ApiRequest,
  type ApiResponse,
  type Transport,
} from '@amigurumi/api-client';
import type { AdminRole, AdminUser, ErrorCode, OperationId } from '@amigurumi/contracts';
import { createAppI18n, type LocaleCode } from '@amigurumi/localization';
import { useAdminSessionStore } from '../../stores/session.ts';

export type Handler = (request: ApiRequest) => ApiResponse | Promise<ApiResponse>;
export type Handlers = Partial<Record<OperationId, Handler>>;

export const ok = (body: unknown, status = 200): ApiResponse => ({ status, body });
export const failure = (code: ErrorCode, status: number): ApiResponse => ({
  status,
  body: { error: { code, message: code, requestId: 'test' } },
});

/** A transport answering from a table of handlers and remembering every call. Unlisted operations answer 503. */
export function fakeTransport(handlers: Handlers): { transport: Transport; calls: ApiRequest[] } {
  const calls: ApiRequest[] = [];
  const transport: Transport = async (request) => {
    calls.push(request);
    const handler = handlers[request.operationId];
    return handler ? handler(request) : failure('unavailable', 503);
  };
  return { transport, calls };
}

export function adminFixture(role: AdminRole, overrides: Partial<AdminUser> = {}): AdminUser {
  return {
    id: '0198f0a0-0000-7000-8000-00000000a001',
    email: `${role}@amigurumi.test`,
    displayName: `Test ${role}`,
    role,
    status: 'active',
    lastLoginAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

export interface Harness {
  pinia: Pinia;
  client: ApiClient;
  queryClient: QueryClient;
  router: Router;
  i18n: ReturnType<typeof createAppI18n>;
  calls: ApiRequest[];
  plugins: unknown[];
  mountPage: (component: Component, props?: Record<string, unknown>) => VueWrapper;
}

export interface HarnessOptions {
  handlers?: Handlers;
  /** Signed-in role. Omit for a signed-out session. */
  role?: AdminRole | null;
  locale?: LocaleCode;
}

/** Providers every dashboard component expects: Pinia, i18n, router, TanStack Query and the API client. */
export function createHarness(options: HarnessOptions = {}): Harness {
  const pinia = createPinia();
  setActivePinia(pinia);
  if (options.role) useAdminSessionStore().setAdmin(adminFixture(options.role));

  const { transport, calls } = fakeTransport(options.handlers ?? {});
  const client = createApiClient({ transport, validateResponses: false });
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0, staleTime: 0 } },
  });
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:pathMatch(.*)*', component: { template: '<div />' } }],
  });
  const i18n = createAppI18n(options.locale ?? 'en');

  const plugins = [
    pinia,
    i18n,
    router,
    {
      install: (app: Parameters<typeof provideApiClient>[0]) => {
        provideApiClient(app, client);
      },
    },
    [VueQueryPlugin, { queryClient }],
  ];

  return {
    pinia,
    client,
    queryClient,
    router,
    i18n,
    calls,
    plugins,
    mountPage: (component, props) =>
      mount(component, {
        props,
        attachTo: document.body,
        global: { plugins: plugins as never[] },
      }),
  };
}

/** Waits until queued promises and Vue's render queue have settled. */
export async function settle(times = 6): Promise<void> {
  for (let i = 0; i < times; i++) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

/** Makes every `(min-width: …)` media query match (wide) or not (narrow), as the real browser would. */
export function setViewport(wide: boolean): void {
  const list = (query: string): MediaQueryList => ({
    matches: wide && query.includes('min-width'),
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    // The legacy listener methods are part of the MediaQueryList type, so the stand-in must have them.
    /* eslint-disable @typescript-eslint/no-deprecated */
    addListener: () => undefined,
    removeListener: () => undefined,
    /* eslint-enable @typescript-eslint/no-deprecated */
    dispatchEvent: () => false,
  });
  window.matchMedia = list;
}

/** Everything in localStorage and sessionStorage as one string, to assert that a secret was never stored. */
export function storageDump(): string {
  const lines: string[] = [];
  for (const store of [localStorage, sessionStorage]) {
    for (let i = 0; i < store.length; i++) {
      const key = store.key(i);
      if (key !== null) lines.push(`${key}=${store.getItem(key) ?? ''}`);
    }
  }
  return lines.join('\n');
}
