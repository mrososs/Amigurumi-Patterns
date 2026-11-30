import type { JsonOperationId, Paginated } from '@amigurumi/contracts';
import { fail, type Handler, type HandlerContext, type MockSession, type Reply } from '../types.ts';

export function paginate<T>(items: readonly T[], page: number, pageSize: number): Paginated<T> {
  const start = (page - 1) * pageSize;
  return {
    items: items.slice(start, start + pageSize),
    page,
    pageSize,
    total: items.length,
    hasMore: start + pageSize < items.length,
  };
}

export const notFound = (what = 'Resource') => fail('not_found', `${what} not found`);

export type UserSession = Extract<MockSession, { kind: 'user' }>;
export type AdminSession = Extract<MockSession, { kind: 'admin' }>;

export function asUser(session: MockSession | null): UserSession | null {
  return session?.kind === 'user' ? session : null;
}

export function asAdmin(session: MockSession | null): AdminSession | null {
  return session?.kind === 'admin' ? session : null;
}

export const unauthenticated = () => fail('unauthenticated', 'Sign in required');

/** Wraps a handler that needs a signed-in reader. The transport already enforces this; this narrows the type. */
export function withUser<Id extends JsonOperationId>(
  fn: (ctx: HandlerContext<Id>, me: UserSession) => Reply<Id>,
): Handler<Id> {
  return (ctx) => {
    const me = asUser(ctx.session);
    return me ? fn(ctx, me) : unauthenticated();
  };
}

/** Same for administrators. */
export function withAdmin<Id extends JsonOperationId>(
  fn: (ctx: HandlerContext<Id>, admin: AdminSession) => Reply<Id>,
): Handler<Id> {
  return (ctx) => {
    const admin = asAdmin(ctx.session);
    return admin ? fn(ctx, admin) : unauthenticated();
  };
}

/** Drops the `userId` owner column so a stored row becomes its strict contract shape. */
export function withoutOwner<T extends { userId: string }>(row: T): Omit<T, 'userId'> {
  const copy: Partial<T> = { ...row };
  delete copy.userId;
  return copy as unknown as Omit<T, 'userId'>;
}

/** Case-insensitive ISO comparison helper: newest first. */
export function byNewest<T>(pick: (item: T) => string | null) {
  return (a: T, b: T): number => (pick(b) ?? '').localeCompare(pick(a) ?? '');
}

export function isoNow(now: Date): string {
  return now.toISOString();
}
