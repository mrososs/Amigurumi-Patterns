import type { StoredAdmin } from '../db.ts';
import { MOCK_CREDENTIALS } from '../fixtures/readers.ts';
import { fail, ok, type HandlerGroup } from '../types.ts';
import { notFound, paginate, withAdmin } from './util.ts';
import { adminView, managedUser, normalizeSearch } from './views.ts';

export const adminPeopleHandlers: HandlerGroup<
  | 'adminListUsers'
  | 'adminUpdateUserStatus'
  | 'adminListAdmins'
  | 'adminInviteAdmin'
  | 'adminUpdateAdmin'
> = {
  // Account facts and one aggregate count only: never notes, highlights, positions, favourites or reminders.
  adminListUsers: withAdmin(({ db, input }) => {
    const q = input.query;
    const needle = q.search ? normalizeSearch(q.search) : null;
    const items = [...db.users.values()]
      .filter(
        (u) =>
          (!q.status || u.status === q.status) &&
          (!q.locale || u.locale === q.locale) &&
          (!needle || normalizeSearch(`${u.displayName} ${u.email}`).includes(needle)),
      )
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const page = paginate(items, q.page, q.pageSize);
    return ok({ ...page, items: page.items.map((u) => managedUser(db, u)) });
  }),

  adminUpdateUserStatus: withAdmin(({ db, input }) => {
    const user = db.users.get(input.params.id);
    if (!user) return notFound('User');
    if (user.status === 'deleted') return fail('conflict', 'A deleted account cannot be changed');
    user.status = input.body.status;
    return ok(managedUser(db, user));
  }),

  adminListAdmins: withAdmin(({ db }) =>
    ok({
      items: [...db.admins.values()]
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
        .map(adminView),
    }),
  ),

  adminInviteAdmin: withAdmin(({ db, input, now }) => {
    const email = input.body.email.trim().toLowerCase();
    if ([...db.admins.values()].some((a) => a.email.toLowerCase() === email)) {
      return fail('conflict', 'An administrator with this email already exists', [
        { path: 'email', message: 'Email already registered' },
      ]);
    }
    const admin: StoredAdmin = {
      id: db.nextId(),
      email,
      // Mock invites skip the email step: the invited admin signs in with the shared prototype password.
      password: MOCK_CREDENTIALS.admins.editor.password,
      displayName: input.body.displayName,
      role: input.body.role,
      status: 'active',
      lastLoginAt: null,
      createdAt: now.toISOString(),
    };
    db.admins.set(admin.id, admin);
    return ok(adminView(admin), 201);
  }),

  adminUpdateAdmin: withAdmin(({ db, input }) => {
    const admin = db.admins.get(input.params.id);
    if (!admin) return notFound('Administrator');
    const { role, status } = input.body;
    const losesOwnership =
      admin.role === 'owner' &&
      admin.status === 'active' &&
      ((role !== undefined && role !== 'owner') || status === 'disabled');
    if (losesOwnership) {
      const owners = [...db.admins.values()].filter(
        (a) => a.role === 'owner' && a.status === 'active',
      );
      if (owners.length <= 1) {
        return fail('conflict', 'The last active owner cannot be demoted or disabled');
      }
    }
    if (role !== undefined) admin.role = role;
    if (status !== undefined) admin.status = status;
    return ok(adminView(admin));
  }),
};
