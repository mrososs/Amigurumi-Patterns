import type { MockDb } from '../db.ts';
import { fail, ok, type HandlerGroup } from '../types.ts';
import { withAdmin } from './util.ts';
import { adminView } from './views.ts';

const ADMIN_SESSION_MS = 7 * 24 * 60 * 60 * 1000;

function sessionBody(db: MockDb, adminId: string) {
  const admin = db.admins.get(adminId);
  const session = db.adminSession;
  if (!admin || !session) return null;
  return {
    admin: adminView(admin),
    session: {
      id: session.id,
      kind: 'admin' as const,
      deviceLabel: 'Prototype browser session',
      createdAt: session.createdAt,
      lastUsedAt: session.lastUsedAt,
      expiresAt: session.expiresAt,
      current: true,
    },
  };
}

export const adminAuthHandlers: HandlerGroup<'adminLogin' | 'adminLogout' | 'adminMe'> = {
  // There is no real cookie in mock mode: the transport holds the session and identifies later /admin calls.
  adminLogin: ({ db, input, now }) => {
    const email = input.body.email.trim().toLowerCase();
    const admin = [...db.admins.values()].find((a) => a.email.toLowerCase() === email);
    if (!admin || admin.password !== input.body.password) {
      return fail('unauthenticated', 'Invalid email or password');
    }
    if (admin.status !== 'active') return fail('forbidden', 'This administrator is disabled');
    admin.lastLoginAt = now.toISOString();
    db.adminSession = {
      id: db.nextId(),
      adminId: admin.id,
      createdAt: now.toISOString(),
      lastUsedAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + ADMIN_SESSION_MS).toISOString(),
    };
    const body = sessionBody(db, admin.id);
    return body ? ok(body) : fail('internal_error', 'Could not create session');
  },

  adminLogout: withAdmin(({ db }) => {
    db.adminSession = null;
    return ok({ ok: true });
  }),

  adminMe: withAdmin(({ db }, admin) => {
    const body = sessionBody(db, admin.adminId);
    return body ? ok(body) : fail('unauthenticated', 'Administrator sign-in required');
  }),
};
