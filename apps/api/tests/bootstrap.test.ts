import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import {
  buildBootstrapSql,
  checkBootstrapPassword,
  checkEmail,
  verifyQuery,
} from '../src/services/admin-bootstrap.ts';
import { call, loginAdmin, seed } from './helpers.ts';

const GOOD = 'Correct-Horse-Battery-9!';

async function run(statements: string[]) {
  for (const sql of statements) await env.DB.prepare(sql).run();
}
const login = (email: string, password: string) =>
  call<{ admin?: { role: string } }>('/admin/auth/login', {
    method: 'POST',
    admin: true,
    json: { email, password },
  });

describe('owner bootstrap: input validation', () => {
  it('accepts strong passwords and explains weak ones without echoing them', () => {
    expect(checkBootstrapPassword(GOOD, 'owner@example.test')).toEqual([]);
    expect(checkBootstrapPassword('short1!', 'owner@example.test')).toEqual(
      expect.arrayContaining([expect.stringMatching(/12 characters/)]),
    );
    expect(checkBootstrapPassword('owner-password-123', 'owner@example.test').join()).toMatch(
      /email name/,
    );
    expect(checkBootstrapPassword('aaaaaaaaaaaaaaaa', 'x@example.test').join()).toMatch(/repeat/i);
    for (const problem of checkBootstrapPassword('short', 'x@example.test'))
      expect(problem).not.toContain('short');
  });

  it('rejects malformed email addresses (also the injection vector)', () => {
    expect(checkEmail('owner@example.test')).toBeNull();
    for (const bad of [
      "a'b@example.test",
      'a@b',
      'no-at-sign',
      '',
      'a b@example.test',
      "x@example.test'; DROP TABLE admin_users;--",
    ]) {
      expect(checkEmail(bad), bad).not.toBeNull();
    }
  });
});

describe('owner bootstrap: creating the owner', () => {
  it('produces SQL that creates an ACTIVE OWNER who can sign in, and never contains the password', async () => {
    await seed();
    const sql = await buildBootstrapSql({
      email: 'New.Owner@Example.test',
      displayName: 'New Owner',
      password: GOOD,
    });
    expect(sql.join('\n')).not.toContain(GOOD);
    expect(sql.join('\n')).toMatch(/pbkdf2-sha256\$100000\$/);
    await run(sql);

    const row = await env.DB.prepare(
      "select role, status, email from admin_users where email = 'new.owner@example.test'",
    ).first<{ role: string; status: string }>();
    expect(row).toMatchObject({ role: 'owner', status: 'active' }); // email normalised to lower case

    const res = await login('new.owner@example.test', GOOD);
    expect(res.status).toBe(200);
    expect(res.body.admin?.role).toBe('owner');
    // owner-only permissions really apply (verification the CLI performs against the live API)
    const cookie = res.headers.get('set-cookie')?.split(';')[0] ?? '';
    expect((await call('/admin/admins', { cookie })).status).toBe(200);
    expect(
      (
        await call('/admin/settings', {
          method: 'PATCH',
          cookie,
          admin: true,
          json: { voiceReaderEnabled: true },
        })
      ).status,
    ).toBe(200);
    expect((await login('new.owner@example.test', 'wrong-password-99!')).status).toBe(401);
  });

  it('upgrades the stored hash to the peppered format on first sign-in', async () => {
    await run(
      await buildBootstrapSql({ email: 'o2@example.test', displayName: 'O2', password: GOOD }),
    );
    expect(
      (
        await env.DB.prepare(
          "select password_hash h from admin_users where email = 'o2@example.test'",
        ).first<{ h: string }>()
      )?.h,
    ).toMatch(/^pbkdf2-sha256\$/);
    expect((await login('o2@example.test', GOOD)).status).toBe(200);
    expect(
      (
        await env.DB.prepare(
          "select password_hash h from admin_users where email = 'o2@example.test'",
        ).first<{ h: string }>()
      )?.h,
    ).toMatch(/^pbkdf2-sha256-p1\$/);
  });

  it('refuses a duplicate email and stores hostile display names as plain text', async () => {
    await run(
      await buildBootstrapSql({
        email: 'dup@example.test',
        displayName: "Robert'); DROP TABLE admin_users;--",
        password: GOOD,
      }),
    );
    expect(
      (
        await env.DB.prepare(
          "select display_name n from admin_users where email = 'dup@example.test'",
        ).first<{ n: string }>()
      )?.n,
    ).toBe("Robert'); DROP TABLE admin_users;--");
    await expect(
      run(
        await buildBootstrapSql({
          email: 'dup@example.test',
          displayName: 'Again',
          password: GOOD,
        }),
      ),
    ).rejects.toThrow();
    expect(
      (await env.DB.prepare('select count(*) n from admin_users').first<{ n: number }>())?.n,
    ).toBe(1);
  });

  it('verifies with a read-only query that selects role and status only', () => {
    expect(verifyQuery('Owner@Example.test')).toBe(
      "SELECT email, role, status FROM admin_users WHERE email = 'owner@example.test';",
    );
    expect(verifyQuery('x')).not.toMatch(/password/i);
  });

  it('rejects weak input before any SQL exists', async () => {
    await expect(
      buildBootstrapSql({ email: 'a@example.test', displayName: 'A', password: 'weak' }),
    ).rejects.toThrow(/characters/);
    await expect(
      buildBootstrapSql({ email: 'bad', displayName: 'A', password: GOOD }),
    ).rejects.toThrow(/email/i);
    await expect(
      buildBootstrapSql({ email: 'a@example.test', displayName: '', password: GOOD }),
    ).rejects.toThrow(/Display name/);
  });
});

describe('owner bootstrap: later password changes', () => {
  it('reset-password replaces the credential and ends every existing session', async () => {
    await seed();
    const cookie = await loginAdmin('owner@example.test');
    expect((await call('/admin/auth/me', { cookie })).status).toBe(200);
    await run(
      await buildBootstrapSql({
        email: 'owner@example.test',
        displayName: 'x',
        password: GOOD,
        mode: 'reset-password',
      }),
    );
    expect((await call('/admin/auth/me', { cookie })).status).toBe(401); // old session revoked
    expect((await login('owner@example.test', 'Synthetic-Admin-Pass-1')).status).toBe(401); // old password dead
    expect((await login('owner@example.test', GOOD)).status).toBe(200);
  });

  it('reset-password for an unknown email changes nothing', async () => {
    await seed();
    await run(
      await buildBootstrapSql({
        email: 'nobody@example.test',
        displayName: 'x',
        password: GOOD,
        mode: 'reset-password',
      }),
    );
    expect(
      (await env.DB.prepare('select count(*) n from admin_users').first<{ n: number }>())?.n,
    ).toBe(3);
  });
});
