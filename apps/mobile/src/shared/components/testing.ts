/* eslint-disable vue/one-component-per-file -- tiny stand-in components for Ionic's web components */
import { createPinia, setActivePinia } from 'pinia';
import { defineComponent, h, type App, type Component, type DefineComponent } from 'vue';
import { createMemoryHistory, createRouter, type RouteRecordRaw } from 'vue-router';
import { VueQueryPlugin, QueryClient } from '@tanstack/vue-query';
import { mount, type VueWrapper } from '@vue/test-utils';
import {
  createApiClient,
  createMemoryTokenStore,
  provideApiClient,
  type ApiClient,
  type ApiClientOptions,
  type TokenStore,
  type Transport,
} from '@amigurumi/api-client';
import type { User } from '@amigurumi/contracts';
import { createAppI18n, type LocaleCode } from '@amigurumi/localization';
import { useSessionStore } from '../../stores/session.ts';

/**
 * Test helpers (used by `*.test.ts` only; never imported by the app).
 * Ionic's web components need a real browser, so tests replace them with light stand-ins that keep the same
 * props and `v-model` contract.
 */

const passthrough = (tag = 'div') =>
  defineComponent({
    render() {
      return h(tag, this.$slots.default?.());
    },
  });

const InputStub = defineComponent({
  props: {
    modelValue: { type: String, default: '' },
    type: { type: String, default: 'text' },
    readonly: Boolean,
  },
  emits: ['update:modelValue'],
  render() {
    return h('input', {
      type: this.type,
      value: this.modelValue,
      readonly: this.readonly,
      onInput: (event: Event) => {
        this.$emit('update:modelValue', (event.target as HTMLInputElement).value);
      },
    });
  },
});

export const ionStubs: Record<string, Component> = {
  IonPage: passthrough(),
  IonContent: passthrough(),
  IonHeader: passthrough('header'),
  IonToolbar: passthrough(),
  IonTitle: passthrough('h1'),
  IonButtons: passthrough(),
  IonRefresher: passthrough(),
  IonRefresherContent: passthrough(),
  IonModal: passthrough(),
  IonAlert: passthrough(),
  IonActionSheet: passthrough(),
  IonInput: InputStub,
};

export interface AppHarness {
  client: ApiClient;
  queryClient: QueryClient;
  router: ReturnType<typeof createRouter>;
  calls: { operationId: string; body: unknown; params: Record<string, string> }[];
}

export interface MountOptions {
  transport: Transport;
  locale?: LocaleCode;
  routes?: RouteRecordRaw[];
  /** Where the router starts, e.g. `/auth/login?redirect=%2Ftabs%2Flibrary`. */
  initialRoute?: string;
  props?: Record<string, unknown>;
  /** A persistent store (default: memory) and the client callbacks, for session-persistence tests. */
  tokens?: TokenStore;
  onSessionLost?: ApiClientOptions['onSessionLost'];
  onSignIn?: ApiClientOptions['onSignIn'];
  /** Start with a signed-in reader (before the component is created), optionally overriding user fields. */
  signedIn?: true | Partial<User>;
}

const Blank = defineComponent({ render: () => h('div') });

/** Mounts a page or component with Pinia, i18n, a memory router, TanStack Query and a fake API transport. */
export async function mountWithApp(
  component: Component,
  options: MountOptions,
): Promise<{ wrapper: VueWrapper; harness: AppHarness }> {
  const pinia = createPinia();
  setActivePinia(pinia);
  const calls: AppHarness['calls'] = [];
  const recording: Transport = (request) => {
    calls.push({ operationId: request.operationId, body: request.body, params: request.params });
    return options.transport(request);
  };
  const client = createApiClient({
    transport: recording,
    tokens: options.tokens ?? createMemoryTokenStore(),
    ...(options.onSessionLost ? { onSessionLost: options.onSessionLost } : {}),
    ...(options.onSignIn ? { onSignIn: options.onSignIn } : {}),
  });
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } },
  });
  const router = createRouter({
    history: createMemoryHistory(),
    routes: options.routes ?? [{ path: '/:pathMatch(.*)*', component: Blank }],
  });
  await router.push(options.initialRoute ?? '/');
  await router.isReady();

  if (options.signedIn) {
    useSessionStore().setUser({
      ...fakeUser,
      ...(options.signedIn === true ? {} : options.signedIn),
    });
    client.tokens.set(fakeTokens);
  }

  const i18n = createAppI18n(options.locale ?? 'en');
  const wrapper = mount(component as DefineComponent, {
    props: options.props ?? {},
    global: {
      plugins: [
        pinia,
        i18n,
        router,
        [VueQueryPlugin, { queryClient }],
        {
          install: (app: App) => {
            provideApiClient(app, client);
          },
        },
      ],
      stubs: ionStubs,
    },
    attachTo: document.body,
  });
  return { wrapper, harness: { client, queryClient, router, calls } };
}

/** JSON reply helper for fake transports. */
export function reply(status: number, body: unknown) {
  return Promise.resolve({ status, body });
}

/** Lets pending promises, query refetches and DOM updates settle. */
export async function settle(times = 6): Promise<void> {
  for (let i = 0; i < times; i += 1) await new Promise((resolve) => setTimeout(resolve, 0));
}

/** A contract-valid reader. */
export const fakeUser: User = {
  id: '0190a000-0000-7000-8000-000000000001',
  email: 'demo@amigurumi.test',
  displayName: 'Demo Reader',
  avatarMediaId: null,
  locale: 'en',
  status: 'active',
  emailVerifiedAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
};

export const fakeTokens = {
  accessToken: 'access-token-for-tests',
  accessTokenExpiresAt: '2030-01-01T00:00:00.000Z',
  refreshToken: 'refresh-token-for-tests-0000',
  refreshTokenExpiresAt: '2030-02-01T00:00:00.000Z',
};

/** Contract-shaped error body, as the API would send it. */
export function errorBody(code: string, details?: { path: string; message: string }[]) {
  return {
    error: {
      code,
      message: `${code} (test)`,
      requestId: 'req_test',
      ...(details ? { details } : {}),
    },
  };
}

/** Toasts shown through `useToast` while a test runs (`toastController` is replaced, see `withIonicMocks`). */
export const presentedToasts: {
  message?: string | undefined;
  cssClass?: string | string[] | undefined;
}[] = [];

/**
 * Replaces the two Ionic APIs that need a real browser: `useIonRouter` (back navigation) and `toastController`.
 * Use as `vi.mock('@ionic/vue', async (orig) => (await import('./testing.ts')).withIonicMocks(await orig()))`.
 */
export function withIonicMocks<T extends object>(actual: T): T {
  return {
    ...actual,
    useIonRouter: () => ({
      canGoBack: () => false,
      back: () => undefined,
      navigate: () => undefined,
    }),
    toastController: {
      create: (options: { message?: string; cssClass?: string | string[] }) => {
        presentedToasts.push({ message: options.message, cssClass: options.cssClass });
        return Promise.resolve({ present: () => Promise.resolve() });
      },
    },
  };
}

/** Signs the fake reader in after mounting (session user plus tokens in the client's memory store). */
export function signInTestUser(harness: AppHarness, overrides: Partial<User> = {}): void {
  useSessionStore().setUser({ ...fakeUser, ...overrides });
  harness.client.tokens.set(fakeTokens);
}
