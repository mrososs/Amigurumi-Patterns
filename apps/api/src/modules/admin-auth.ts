import { and, eq, isNull, ne } from 'drizzle-orm';
import { setCookie } from 'hono/cookie';
import { adminSessions, adminUsers } from '@amigurumi/database';
import type { AdminUser, Session } from '@amigurumi/contracts';
import { ADMIN_ABSOLUTE_MS, ADMIN_COOKIE, adminSessionId } from '../security/admin-session.ts';
import { randomToken, sha256Hex } from '../security/crypto.ts';
import { createPasswordHasher } from '../security/password.ts';
import { enforceLimit } from '../security/rate-limit.ts';
import { audit } from '../services/audit.ts';
import { notFound, unauthenticated, validationFailed } from '../utils/errors.ts';
import { nowIso, uuidFromHex } from '../utils/ids.ts';
import { requireAdmin, type HandlerMap } from '../routes/define.ts';

export function toAdminUser(row: typeof adminUsers.$inferSelect): AdminUser {
  return {
    id: row.id,
    email: row.email,
    displayName: row.displayName,
    role: row.role,
    status: row.status,
    lastLoginAt: row.lastLoginAt,
    createdAt: row.createdAt,
  };
}

function toSession(row: typeof adminSessions.$inferSelect, current: boolean): Session {
  return {
    id: uuidFromHex(row.id), // the stored id is a hash of the secret cookie; expose only a non-usable UUID-shaped handle
    kind: 'admin',
    deviceLabel: null,
    createdAt: row.createdAt,
    lastUsedAt: row.lastUsedAt,
    expiresAt: row.expiresAt,
    current,
  };
}

/** Hash verified when the email is unknown, so response time does not reveal which emails are administrators. */
const DUMMY_HASH =
  'pbkdf2-sha256$100000$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

export const adminAuthHandlers: HandlerMap = {
  async adminLogin({ c, db, config, body }) {
    const email = body.email.toLowerCase();
    await enforceLimit(c, `adminLogin:acct:${await sha256Hex(email)}`, 5, 900);

    const hasher = createPasswordHasher(config.passwordIterations, config.passwordPepper);
    const [admin] = await db.select().from(adminUsers).where(eq(adminUsers.email, email)).limit(1);
    const valid = await hasher.verify({
      hash: admin?.passwordHash ?? DUMMY_HASH,
      password: body.password,
    });
    if (!admin || !valid || admin.status !== 'active')
      throw unauthenticated('Invalid email or password');
    if (hasher.needsUpgrade(admin.passwordHash)) {
      // e.g. an administrator created by the bootstrap command (which never sees the secret pepper): re-hash with it now.
      await db
        .update(adminUsers)
        .set({ passwordHash: await hasher.hash(body.password) })
        .where(eq(adminUsers.id, admin.id));
    }

    const cookieValue = randomToken(32);
    const now = Date.now();
    const sessionRow = {
      id: await adminSessionId(config.adminSessionPepper, cookieValue),
      adminId: admin.id,
      createdAt: new Date(now).toISOString(),
      lastUsedAt: new Date(now).toISOString(),
      expiresAt: new Date(now + ADMIN_ABSOLUTE_MS).toISOString(),
      revokedAt: null,
    };
    await db.insert(adminSessions).values(sessionRow);
    await db.update(adminUsers).set({ lastLoginAt: nowIso() }).where(eq(adminUsers.id, admin.id));

    // The `__Host-` prefix requires Secure + Path=/ and forbids Domain. Browsers accept Secure cookies on http://localhost.
    setCookie(c, ADMIN_COOKIE, cookieValue, {
      httpOnly: true,
      secure: true,
      sameSite: 'Strict',
      path: '/',
      maxAge: ADMIN_ABSOLUTE_MS / 1000,
    });
    await audit(c, admin.id, 'admin.login', 'admin_user', admin.id);
    return {
      admin: toAdminUser({ ...admin, lastLoginAt: sessionRow.lastUsedAt }),
      session: toSession(sessionRow, true),
    };
  },

  async adminChangePassword({ c, db, config, admin, body }) {
    const principal = requireAdmin({ admin });
    // A stolen session must not be able to guess the current password: limit per administrator as well.
    await enforceLimit(c, `adminChangePassword:acct:${principal.adminId}`, 5, 900);
    const hasher = createPasswordHasher(config.passwordIterations, config.passwordPepper);
    const [row] = await db
      .select()
      .from(adminUsers)
      .where(eq(adminUsers.id, principal.adminId))
      .limit(1);
    if (
      !row ||
      !(await hasher.verify({ hash: row.passwordHash, password: body.currentPassword }))
    ) {
      throw validationFailed('The current password is incorrect', [
        { path: 'currentPassword', message: 'Incorrect' },
      ]);
    }
    await db
      .update(adminUsers)
      .set({ passwordHash: await hasher.hash(body.newPassword) })
      .where(eq(adminUsers.id, principal.adminId));
    // Every OTHER session of this administrator ends; the one making the change continues.
    await db
      .update(adminSessions)
      .set({ revokedAt: nowIso() })
      .where(
        and(
          eq(adminSessions.adminId, principal.adminId),
          ne(adminSessions.id, principal.sessionId),
          isNull(adminSessions.revokedAt),
        ),
      );
    await audit(c, principal.adminId, 'admin.change_password', 'admin_user', principal.adminId);
    return { ok: true as const };
  },

  async adminLogout({ c, db, admin }) {
    const principal = requireAdmin({ admin });
    await db
      .update(adminSessions)
      .set({ revokedAt: nowIso() })
      .where(eq(adminSessions.id, principal.sessionId));
    setCookie(c, ADMIN_COOKIE, '', {
      httpOnly: true,
      secure: true,
      sameSite: 'Strict',
      path: '/',
      maxAge: 0,
    });
    await audit(c, principal.adminId, 'admin.logout', 'admin_user', principal.adminId);
    return { ok: true as const };
  },

  async adminMe({ db, admin }) {
    const principal = requireAdmin({ admin });
    const [row] = await db
      .select()
      .from(adminUsers)
      .where(eq(adminUsers.id, principal.adminId))
      .limit(1);
    const [session] = await db
      .select()
      .from(adminSessions)
      .where(eq(adminSessions.id, principal.sessionId))
      .limit(1);
    if (!row || !session) throw notFound('Session');
    return { admin: toAdminUser(row), session: toSession(session, true) };
  },
};
