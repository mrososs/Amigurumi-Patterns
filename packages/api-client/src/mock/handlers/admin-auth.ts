import type { AdminSessionState, MockDb } from '../db.ts';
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

export const adminAuthHandlers: HandlerGroup<
  'adminLogin' | 'adminLogout' | 'adminMe' | 'adminChangePassword'
> = {
  // There is no real cookie in mock mode: the transport holds the session and identifies later /admin calls.
  adminLogin: ({ db, input, now }) => {
    const email = input.body.email.trim().toLowerCase();
    const admin = [...db.admins.values()].find((a) => a.email.toLowerCase() === email);
    if (!admin || admin.password !== input.body.password) {
      return fail('unauthenticated', 'Invalid email or password');
    }
    if (admin.status !== 'active') return fail('forbidden', 'This administrator is disabled');
    admin.lastLoginAt = now.toISOString();
    // Signing in again keeps older sessions alive server-side (they are other browsers), like the real API.
    const session: AdminSessionState = {
      id: db.nextId(),
      adminId: admin.id,
      createdAt: now.toISOString(),
      lastUsedAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + ADMIN_SESSION_MS).toISOString(),
      revokedAt: null,
    };
    db.adminSessions.push(session);
    db.adminSession = session;
    const body = sessionBody(db, admin.id);
    return body ? ok(body) : fail('internal_error', 'Could not create session');
  },

  adminLogout: withAdmin(({ db, now }) => {
    if (db.adminSession) db.adminSession.revokedAt = now.toISOString();
    db.adminSession = null;
    return ok({ ok: true });
  }),

  adminMe: withAdmin(({ db }, admin) => {
    const body = sessionBody(db, admin.adminId);
    return body ? ok(body) : fail('unauthenticated', 'Administrator sign-in required');
  }),

  adminChangePassword: withAdmin(({ db, input, now }, who) => {
    const admin = db.admins.get(who.adminId);
    if (!admin) return fail('unauthenticated', 'Administrator sign-in required');
    if (admin.password !== input.body.currentPassword) {
      return fail('validation_failed', 'The current password is wrong', [
        { path: 'currentPassword', message: 'Current password is incorrect' },
      ]);
    }
    admin.password = input.body.newPassword;
    // Every other session of this administrator is signed out; the current one stays.
    for (const session of db.adminSessions) {
      if (session.adminId === admin.id && session.id !== db.adminSession?.id) {
        session.revokedAt ??= now.toISOString();
      }
    }
    return ok({ ok: true });
  }),
};
