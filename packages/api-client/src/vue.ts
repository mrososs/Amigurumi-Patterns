/* eslint-disable @typescript-eslint/no-generated-empty-object-type --
   CallInput<Id> legitimately resolves to `{}` for operations without parameters (e.g. listCategories). */
import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
  type UseMutationOptions,
  type UseQueryOptions,
} from '@tanstack/vue-query';
import { computed, inject, type App, type ComputedRef, type MaybeRefOrGetter, toValue } from 'vue';
import type { JsonOperationId, OperationId } from '@amigurumi/contracts';
import type { ApiClient } from './client.ts';
import type { ApiClientError } from './errors.ts';
import type { CallInput, CallOutput, InputArgs } from './types.ts';

const API_CLIENT_KEY = Symbol('amigurumi-api-client');

export function provideApiClient(app: App, client: ApiClient): void {
  app.provide(API_CLIENT_KEY, client);
}

export function useApiClient(): ApiClient {
  const client = inject<ApiClient | undefined>(API_CLIENT_KEY, undefined);
  if (!client)
    throw new Error('ApiClient not provided. Call provideApiClient(app, client) at start-up.');
  return client;
}

/** Cache key for an operation call. Invalidate by operation id prefix: `invalidate('listFavorites')`. */
export function queryKey<Id extends OperationId>(
  id: Id,
  input?: CallInput<Id>,
): readonly unknown[] {
  return input === undefined ? [id] : [id, input];
}

type QueryOpts<Id extends JsonOperationId> = Omit<
  UseQueryOptions<CallOutput<Id>, ApiClientError>,
  'queryKey' | 'queryFn'
>;

/**
 * Typed query for one operation. `input` may be reactive. Loading, error and refetch state come from TanStack.
 * Errors are always `ApiClientError`, so screens map `error.code` to a translated message.
 */
export function useApiQuery<Id extends JsonOperationId>(
  id: Id,
  input?: MaybeRefOrGetter<CallInput<Id> | undefined>,
  options?: QueryOpts<Id>,
) {
  const client = useApiClient();
  const key = computed(() => queryKey(id, toValue(input)));
  return useQuery<CallOutput<Id>, ApiClientError>({
    ...(options as object),
    queryKey: key,
    queryFn: () => client.call(id, ...([toValue(input)] as unknown as InputArgs<Id>)),
  });
}

/** Typed mutation; invalidate related queries in `onSuccess`. */
export function useApiMutation<Id extends JsonOperationId>(
  id: Id,
  options?: Omit<UseMutationOptions<CallOutput<Id>, ApiClientError, CallInput<Id>>, 'mutationFn'>,
) {
  const client = useApiClient();
  return useMutation<CallOutput<Id>, ApiClientError, CallInput<Id>>({
    ...(options as object),
    mutationFn: (input) => client.call(id, ...([input] as unknown as InputArgs<Id>)),
  });
}

/** `const invalidate = useInvalidate(); invalidate('listFavorites')` */
export function useInvalidate(): (...ids: OperationId[]) => Promise<void> {
  const queryClient: QueryClient = useQueryClient();
  return async (...ids) => {
    await Promise.all(ids.map((id) => queryClient.invalidateQueries({ queryKey: [id] })));
  };
}

export type ApiQueryResult<Id extends OperationId> = ComputedRef<CallOutput<Id> | undefined>;
