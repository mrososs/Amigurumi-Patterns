import { and, desc, eq, sql } from 'drizzle-orm';
import { adPlacements, adminUsers, sessions, users } from '@amigurumi/database';
import type { ManagedUser } from '@amigurumi/contracts';
import { randomToken } from '../security/crypto.ts';
import { createPasswordHasher } from '../security/password.ts';
import { requireAdmin, type HandlerMap } from '../routes/define.ts';
import { audit } from '../services/audit.ts';
import { sendEmail } from '../services/email.ts';
import { conflict, notFound } from '../utils/errors.ts';
import { nowIso, uuidv7 } from '../utils/ids.ts';
import { toAdminUser } from './admin-auth.ts';
import { toAdPlacement } from './catalog.ts';

interface ManagedRow {
  id: string;
  email: string;
  name: string;
  locale: 'ar' | 'en';
  status: 'active' | 'suspended' | 'deleted';
  created_at: number;
  completed: number;
  last_active: number | null;
}

const toManaged = (r: ManagedRow): ManagedUser => ({
  id: r.id,
  email: r.email,
  displayName: r.name,
  locale: r.locale,
  status: r.status,
  createdAt: new Date(r.created_at).toISOString(),
  lastActiveAt: r.last_active ? new Date(r.last_active).toISOString() : null,
  completedPatterns: Number(r.completed),
});

/**
 * ADMIN VIEW OF READERS: account facts plus ONE aggregate count (completed patterns). Notes, highlights, reading positions,
 * favourites and reminders are never selected here.
 */
const MANAGED_SELECT = sql`
  select u.id, u.email, u.name, u.locale, u.status, u.created_at,
    (select count(*) from reading_progress rp where rp.user_id = u.id and rp.completed_at is not null) as completed,
    (select max(s.updated_at) from sessions s where s.user_id = u.id) as last_active
  from users u`;

export const adminPeopleHandlers: HandlerMap = {
  async adminListUsers({ db, query }) {
    const conds = [
      sql`u.status != 'deleted'`,
      ...(query.status ? [sql`u.status = ${query.status}`] : []),
      ...(query.locale ? [sql`u.locale = ${query.locale}`] : []),
      ...(query.search
        ? [sql`(u.email like ${`%${query.search}%`} or u.name like ${`%${query.search}%`})`]
        : []),
    ];
    const where = sql.join(conds, sql` and `);
    const [count] = await db.all<{ n: number }>(
      sql`select count(*) as n from users u where ${where}`,
    );
    const rows = await db.all<ManagedRow>(
      sql`${MANAGED_SELECT} where ${where} order by u.created_at desc limit ${query.pageSize} offset ${(query.page - 1) * query.pageSize}`,
    );
    const total = Number(count?.n ?? 0);
    return {
      items: rows.map(toManaged),
      page: query.page,
      pageSize: query.pageSize,
      total,
      hasMore: query.page * query.pageSize < total,
    };
  },

  async adminUpdateUserStatus({ c, db, admin, params, body }) {
    const { adminId } = requireAdmin({ admin });
    const updated = await db
      .update(users)
      .set({ status: body.status, updatedAt: new Date() })
      .where(and(eq(users.id, params.id), sql`${users.status} != 'deleted'`))
      .returning({ id: users.id });
    if (updated.length === 0) throw notFound('User');
    if (body.status === 'suspended')
      await db.delete(sessions).where(eq(sessions.userId, params.id)); // revoke every device
    await audit(c, adminId, `user.${body.status}`, 'user', params.id);
    const [row] = await db.all<ManagedRow>(sql`${MANAGED_SELECT} where u.id = ${params.id}`);
    if (!row) throw notFound('User');
    return toManaged(row);
  },

  async adminListAdmins({ db }) {
    const rows = await db.select().from(adminUsers).orderBy(desc(adminUsers.createdAt));
    return { items: rows.map(toAdminUser) };
  },

  /**
   * Creates the account with a one-time temporary password delivered through the email adapter.
   * LIMITATION: the contract has no "change password" operation yet (see BACKEND-HANDOFF, contract proposals).
   */
  async adminInviteAdmin({ c, db, config, admin, body }) {
    const { adminId } = requireAdmin({ admin });
    const email = body.email.toLowerCase();
    const [dup] = await db
      .select({ id: adminUsers.id })
      .from(adminUsers)
      .where(eq(adminUsers.email, email))
      .limit(1);
    if (dup) throw conflict('An administrator with this email already exists');
    const temporary = randomToken(12);
    const [row] = await db
      .insert(adminUsers)
      .values({
        id: uuidv7(),
        email,
        passwordHash: await createPasswordHasher(
          config.passwordIterations,
          config.passwordPepper,
        ).hash(temporary),
        displayName: body.displayName,
        role: body.role,
        status: 'active',
        createdAt: nowIso(),
      })
      .returning();
    if (!row) throw new Error('insert returned no row');
    await sendEmail(db, config, {
      to: email,
      subject: 'Your Amigurumi dashboard account',
      body: `A temporary password was created for you: ${temporary}`,
    });
    await audit(c, adminId, 'admin.invite', 'admin_user', row.id, { role: row.role });
    return toAdminUser(row);
  },

  async adminUpdateAdmin({ c, db, admin, params, body }) {
    const { adminId } = requireAdmin({ admin });
    const [target] = await db
      .select()
      .from(adminUsers)
      .where(eq(adminUsers.id, params.id))
      .limit(1);
    if (!target) throw notFound('Administrator');
    const demoting = (body.role && body.role !== 'owner') || body.status === 'disabled';
    if (target.role === 'owner' && demoting) {
      const [owners] = await db
        .select({ n: sql<number>`count(*)` })
        .from(adminUsers)
        .where(and(eq(adminUsers.role, 'owner'), eq(adminUsers.status, 'active')));
      if (Number(owners?.n ?? 0) <= 1) throw conflict('At least one active owner must remain');
    }
    const [row] = await db
      .update(adminUsers)
      .set({
        ...(body.role ? { role: body.role } : {}),
        ...(body.status ? { status: body.status } : {}),
      })
      .where(eq(adminUsers.id, params.id))
      .returning();
    if (!row) throw notFound('Administrator');
    await audit(c, adminId, 'admin.update', 'admin_user', row.id, {
      role: row.role,
      status: row.status,
    });
    return toAdminUser(row);
  },

  // ── Advertising settings ────────────────────────────────────────────────
  async adminListAdPlacements({ db }) {
    return { items: (await db.select().from(adPlacements)).map(toAdPlacement) };
  },

  async adminCreateAdPlacement({ c, db, admin, body }) {
    const { adminId } = requireAdmin({ admin });
    const [dup] = await db
      .select({ id: adPlacements.id })
      .from(adPlacements)
      .where(eq(adPlacements.slot, body.slot))
      .limit(1);
    if (dup) throw conflict('A placement for this slot already exists');
    const [row] = await db
      .insert(adPlacements)
      .values({ id: uuidv7(), ...body, updatedAt: nowIso() })
      .returning();
    if (!row) throw new Error('insert returned no row');
    await audit(c, adminId, 'ads.create', 'ad_placement', row.id, {
      slot: row.slot,
      testMode: row.testMode,
    });
    return toAdPlacement(row);
  },

  async adminUpdateAdPlacement({ c, db, admin, params, body }) {
    const { adminId } = requireAdmin({ admin });
    const [row] = await db
      .update(adPlacements)
      .set({ ...body, updatedAt: nowIso() })
      .where(eq(adPlacements.id, params.id))
      .returning();
    if (!row) throw notFound('Ad placement');
    await audit(c, adminId, 'ads.update', 'ad_placement', row.id, {
      enabled: row.enabled,
      testMode: row.testMode,
    });
    return toAdPlacement(row);
  },
};
