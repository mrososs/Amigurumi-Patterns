import { env } from 'cloudflare:workers';
import { describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../src/config/config.ts';
import { createDb } from '../src/db/client.ts';
import { isAllowedRecipient, sendEmail } from '../src/services/email.ts';
import { asLocale, renderEmail } from '../src/services/email-templates.ts';
import {
  PUSH_MAX_PER_RUN,
  createFcmClient,
  decryptToken,
  dispatchPush,
  encryptToken,
  type PushClient,
  type PushMessage,
  type SendOutcome,
} from '../src/services/push.ts';
import { dueFireKey, runReminders } from '../src/services/reminders.ts';
import { registerReader } from './helpers.ts';

const resendConfig = (extra: Record<string, string> = {}) =>
  loadConfig({
    ...env,
    EMAIL_MODE: 'resend',
    EMAIL_DELIVERY_ENABLED: 'true',
    RESEND_API_KEY: 're_test_key',
    EMAIL_FROM: 'Amigurumi <no-reply@example.test>',
    EMAIL_ALLOWED_RECIPIENTS: '@example.test,friend@other.test',
    ...extra,
  });

const KEY = 'unit-test-push-token-key-0123456789abcdef';
const pushConfig = () =>
  loadConfig({
    ...env,
    PUSH_DELIVERY_ENABLED: 'true',
    FCM_SERVICE_ACCOUNT: '{}',
    PUSH_TOKEN_KEY: KEY,
  });

describe('email: Resend adapter (off by default)', () => {
  const db = () => createDb(env.DB);
  const message = {
    to: 'reader@example.test',
    subject: 'Hi',
    body: 'Link: https://x.test/?token=SECRET',
  };

  it('writes to the outbox and never calls the network while delivery is disabled', async () => {
    const fetcher = vi.fn();
    expect(await sendEmail(db(), loadConfig(env), message, fetcher)).toBe('outbox');
    expect(
      await sendEmail(db(), resendConfig({ EMAIL_DELIVERY_ENABLED: 'false' }), message, fetcher),
    ).toBe('outbox');
    expect(fetcher).not.toHaveBeenCalled();
    expect(
      (await env.DB.prepare('select count(*) n from email_outbox').first<{ n: number }>())?.n,
    ).toBe(2);
  });

  it('sends through Resend when enabled and the recipient is allow-listed', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response('{"id":"x"}', { status: 200 }));
    expect(await sendEmail(db(), resendConfig(), message, fetcher)).toBe('sent');
    const [url, init] = fetcher.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.resend.com/emails');
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer re_test_key');
    expect(JSON.parse(init.body as string)).toEqual({
      from: 'Amigurumi <no-reply@example.test>',
      to: ['reader@example.test'],
      subject: 'Hi',
      text: message.body,
    });
    expect(
      (await env.DB.prepare('select count(*) n from email_outbox').first<{ n: number }>())?.n,
    ).toBe(0);
  });

  it('blocks recipients outside the allow-list (non-production) without calling the provider', async () => {
    const fetcher = vi.fn();
    expect(
      await sendEmail(db(), resendConfig(), { ...message, to: 'stranger@real.example' }, fetcher),
    ).toBe('blocked');
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('survives provider failures and network errors, and logs neither the address nor the link', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    try {
      expect(
        await sendEmail(
          db(),
          resendConfig(),
          message,
          vi.fn().mockResolvedValue(new Response('no', { status: 500 })),
        ),
      ).toBe('failed');
      expect(
        await sendEmail(
          db(),
          resendConfig(),
          message,
          vi.fn().mockRejectedValue(new Error('boom')),
        ),
      ).toBe('failed');
      const logged = log.mock.calls.map((c) => String(c[0])).join('\n');
      expect(logged).not.toContain('reader@example.test');
      expect(logged).not.toContain('SECRET');
    } finally {
      log.mockRestore();
    }
  });

  it('matches exact addresses and @domain suffixes only', () => {
    const list = ['@example.test', 'friend@other.test'];
    expect(isAllowedRecipient('A@Example.test', list)).toBe(true);
    expect(isAllowedRecipient('friend@other.test', list)).toBe(true);
    expect(isAllowedRecipient('x@other.test', list)).toBe(false);
    expect(isAllowedRecipient('x@evil-example.test', list)).toBe(false);
    expect(isAllowedRecipient('x@example.test.evil.com', list)).toBe(false);
  });

  it('renders verification and reset emails in both languages with the link', () => {
    for (const kind of ['verify-email', 'reset-password'] as const) {
      for (const locale of ['en', 'ar'] as const) {
        const mail = renderEmail(kind, locale, 'https://app.test/x?token=T');
        expect(mail.body).toContain('https://app.test/x?token=T');
        expect(mail.subject.length).toBeGreaterThan(3);
      }
    }
    expect(renderEmail('verify-email', 'ar', 'l').subject).toMatch(/[؀-ۿ]/);
    expect(asLocale('fr')).toBe('en');
  });
});

describe('push: token encryption', () => {
  it('round-trips, never stores the token in clear and rejects wrong keys and tampering', async () => {
    const token = 'fcm-token-ABCDEFGHIJKLMNOP';
    const sealed = await encryptToken(token, KEY);
    expect(sealed).not.toContain(token);
    expect(sealed.startsWith('v1.')).toBe(true);
    expect(await decryptToken(sealed, KEY)).toBe(token);
    expect(await decryptToken(sealed, 'another-key-0123456789abcdef0123456789')).toBeNull();
    expect(await decryptToken(`${sealed.slice(0, -4)}AAAA`, KEY)).toBeNull();
    expect(await decryptToken('garbage', KEY)).toBeNull();
    expect(await encryptToken(token, KEY)).not.toBe(sealed); // fresh IV every time
  });
});

describe('push: FCM HTTP v1 client', () => {
  async function serviceAccount() {
    const pair = (await crypto.subtle.generateKey(
      {
        name: 'RSASSA-PKCS1-v1_5',
        modulusLength: 2048,
        publicExponent: new Uint8Array([1, 0, 1]),
        hash: 'SHA-256',
      },
      true,
      ['sign', 'verify'],
    )) as CryptoKeyPair;
    const der = new Uint8Array(
      (await crypto.subtle.exportKey('pkcs8', pair.privateKey)) as ArrayBuffer,
    );
    const pem = `-----BEGIN PRIVATE KEY-----\n${btoa(String.fromCharCode(...der))}\n-----END PRIVATE KEY-----\n`;
    return JSON.stringify({
      client_email: 'sa@demo.iam.gserviceaccount.com',
      private_key: pem,
      project_id: 'demo-project',
    });
  }
  const msg: PushMessage = { title: 'T', body: 'B', data: { kind: 'announcement' } };

  it('exchanges a signed JWT for an access token once, then posts the message', async () => {
    const fetcher = vi.fn((url: string) =>
      Promise.resolve(
        url.includes('oauth2')
          ? new Response('{"access_token":"ya29.x","expires_in":3600}', { status: 200 })
          : new Response('{"name":"m"}', { status: 200 }),
      ),
    );
    const client = createFcmClient(await serviceAccount(), fetcher as unknown as typeof fetch);
    expect(await client.send('device-token-1', msg)).toBe('sent');
    expect(await client.send('device-token-2', msg)).toBe('sent');
    const calls = fetcher.mock.calls as unknown as [string, RequestInit][];
    expect(calls.filter(([u]) => u.includes('oauth2'))).toHaveLength(1); // access token cached
    const assertion = (calls[0]?.[1].body as URLSearchParams).get('assertion') ?? '';
    const [header, claims] = assertion
      .split('.')
      .slice(0, 2)
      .map(
        (p) =>
          JSON.parse(atob(p.replaceAll('-', '+').replaceAll('_', '/'))) as Record<string, unknown>,
      );
    expect(header).toMatchObject({ alg: 'RS256' });
    expect(claims).toMatchObject({
      iss: 'sa@demo.iam.gserviceaccount.com',
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
    });
    const send = calls.find(([u]) => u.includes('fcm.googleapis.com'));
    expect(send?.[0]).toBe('https://fcm.googleapis.com/v1/projects/demo-project/messages:send');
    expect((send?.[1].headers as Record<string, string>).authorization).toBe('Bearer ya29.x');
    expect(JSON.parse(send?.[1].body as string)).toMatchObject({
      message: { token: 'device-token-1', notification: { title: 'T', body: 'B' } },
    });
  });

  it('classifies provider answers', async () => {
    const outcome = async (status: number): Promise<SendOutcome> => {
      const fetcher = vi.fn((url: string) =>
        Promise.resolve(
          url.includes('oauth2')
            ? new Response('{"access_token":"t"}')
            : new Response('{}', { status }),
        ),
      );
      return createFcmClient(await serviceAccount(), fetcher as unknown as typeof fetch).send(
        'tok',
        msg,
      );
    };
    expect(await outcome(404)).toBe('invalid-token');
    expect(await outcome(429)).toBe('transient');
    expect(await outcome(503)).toBe('transient');
    expect(await outcome(400)).toBe('failed');
  });

  it('reports failure (not an exception) when the access token cannot be obtained', async () => {
    const client = createFcmClient(
      await serviceAccount(),
      vi.fn().mockResolvedValue(new Response('no', { status: 401 })),
    );
    expect(await client.send('tok', msg)).toBe('failed');
  });
});

describe('push: dispatch', () => {
  const db = () => createDb(env.DB);

  async function device(userId: string, token: string, locale: 'ar' | 'en' = 'en') {
    await env.DB.prepare(
      'insert into devices (user_id, platform, token_hash, token_ciphertext, locale, updated_at) values (?, ?, ?, ?, ?, ?)',
    )
      .bind(
        userId,
        'android',
        `hash-${token}`,
        await encryptToken(token, KEY),
        locale,
        new Date().toISOString(),
      )
      .run();
  }
  async function note(userId: string, kind: string, title = 'Title') {
    const id = crypto.randomUUID();
    await env.DB.prepare(
      'insert into notifications (id, user_id, kind, title, body, created_at) values (?, ?, ?, ?, ?, ?)',
    )
      .bind(id, userId, kind, title, 'Body', new Date().toISOString())
      .run();
    return id;
  }
  const deliveries = (id: string) =>
    env.DB.prepare(
      "select status, detail from notification_deliveries where notification_id = ? and channel = 'push'",
    )
      .bind(id)
      .all<{ status: string; detail: string }>();
  const fake = (outcome: SendOutcome) => {
    const sent: { token: string; message: PushMessage }[] = [];
    const client: PushClient = {
      send: (token, message) => {
        sent.push({ token, message });
        return Promise.resolve(outcome);
      },
    };
    return { client, sent };
  };

  it('does nothing while push delivery is disabled', async () => {
    const reader = await registerReader();
    await device(reader.userId, 'tok-a');
    await note(reader.userId, 'new-pattern');
    const { client, sent } = fake('sent');
    expect(await dispatchPush(db(), loadConfig(env), client)).toEqual({ attempted: 0, sent: 0 });
    expect(sent).toHaveLength(0);
  });

  it('sends once per notification and is idempotent across runs', async () => {
    const reader = await registerReader();
    await device(reader.userId, 'tok-b');
    const id = await note(reader.userId, 'new-pattern', 'New bunny');
    const { client, sent } = fake('sent');
    expect(await dispatchPush(db(), pushConfig(), client)).toEqual({ attempted: 1, sent: 1 });
    expect(sent[0]).toMatchObject({
      token: 'tok-b',
      message: { title: 'New bunny', data: { kind: 'new-pattern', notificationId: id } },
    });
    expect((await deliveries(id)).results).toEqual([{ status: 'sent', detail: '1 device(s)' }]);
    expect(await dispatchPush(db(), pushConfig(), client)).toEqual({ attempted: 0, sent: 0 });
    expect(sent).toHaveLength(1);
  });

  it('retries transient failures on the next run and leaves no delivery row meanwhile', async () => {
    const reader = await registerReader();
    await device(reader.userId, 'tok-c');
    const id = await note(reader.userId, 'announcement');
    expect((await dispatchPush(db(), pushConfig(), fake('transient').client)).sent).toBe(0);
    expect((await deliveries(id)).results).toHaveLength(0);
    expect((await dispatchPush(db(), pushConfig(), fake('sent').client)).sent).toBe(1);
  });

  it('removes devices FCM reports as unregistered and records the permanent failure', async () => {
    const reader = await registerReader();
    await device(reader.userId, 'tok-d');
    const id = await note(reader.userId, 'announcement');
    await dispatchPush(db(), pushConfig(), fake('invalid-token').client);
    expect((await deliveries(id)).results[0]?.status).toBe('failed');
    expect(
      (
        await env.DB.prepare('select count(*) n from devices where user_id = ?')
          .bind(reader.userId)
          .first<{ n: number }>()
      )?.n,
    ).toBe(0);
  });

  it('respects the reader’s notification preference', async () => {
    const reader = await registerReader();
    await device(reader.userId, 'tok-e');
    await env.DB.prepare(
      'insert into notification_preferences (user_id, new_patterns, reminders, announcements) values (?, 0, 1, 1)',
    )
      .bind(reader.userId)
      .run();
    const id = await note(reader.userId, 'new-pattern');
    const { client, sent } = fake('sent');
    await dispatchPush(db(), pushConfig(), client);
    expect(sent).toHaveLength(0);
    expect((await deliveries(id)).results[0]).toMatchObject({ status: 'skipped' });
  });

  it('never puts the reader’s own reminder title into the push payload', async () => {
    const reader = await registerReader();
    await device(reader.userId, 'tok-f', 'ar');
    await note(reader.userId, 'reminder', 'My private surprise gift for Sara');
    const { client, sent } = fake('sent');
    await dispatchPush(db(), pushConfig(), client);
    const payload = JSON.stringify(sent[0]?.message);
    expect(payload).not.toContain('private surprise');
    expect(sent[0]?.message.title).toMatch(/[؀-ۿ]/);
  });

  it('caps one run so it stays inside the Worker subrequest budget', async () => {
    const reader = await registerReader();
    await device(reader.userId, 'tok-g');
    for (let i = 0; i < PUSH_MAX_PER_RUN + 5; i += 1) await note(reader.userId, 'announcement');
    const { client, sent } = fake('sent');
    await dispatchPush(db(), pushConfig(), client);
    expect(sent.length).toBeLessThanOrEqual(PUSH_MAX_PER_RUN);
  });
});

describe('reminders: when is one due?', () => {
  const base = { enabled: true, weekdaysJson: '[]', date: null, timezone: 'Asia/Riyadh' } as const; // UTC+3, no DST
  const at = (iso: string) => new Date(iso);

  it('fires a daily reminder from its local time until the grace window ends', () => {
    const r = { ...base, time: '20:30', repeat: 'daily' } as const;
    expect(dueFireKey(r, at('2026-12-01T17:29:00Z'))).toBeNull(); // 20:29 local
    expect(dueFireKey(r, at('2026-12-01T17:30:00Z'))).toBe('2026-12-01T20:30');
    expect(dueFireKey(r, at('2026-12-01T17:44:00Z'))).toBe('2026-12-01T20:30');
    expect(dueFireKey(r, at('2026-12-01T17:45:00Z'))).toBeNull(); // grace over
  });

  it('uses the reminder’s own time zone', () => {
    const r = { ...base, time: '09:00', repeat: 'daily', timezone: 'America/New_York' } as const; // UTC-5 in December
    expect(dueFireKey(r, at('2026-12-01T14:05:00Z'))).toBe('2026-12-01T09:00');
    expect(dueFireKey(r, at('2026-12-01T06:05:00Z'))).toBeNull();
  });

  it('fires just after midnight for a reminder set shortly before it', () => {
    const r = { ...base, time: '23:55', repeat: 'daily' } as const;
    expect(dueFireKey(r, at('2026-12-01T21:05:00Z'))).toBe('2026-12-01T23:55'); // 00:05 on 2 Dec locally
  });

  it('honours weekdays (0 = Sunday) and one-off dates', () => {
    // 2026-12-01 is a Tuesday (2)
    const weekly = (days: number[]) =>
      ({ ...base, time: '20:30', repeat: 'weekly', weekdaysJson: JSON.stringify(days) }) as const;
    expect(dueFireKey(weekly([2]), at('2026-12-01T17:31:00Z'))).toBe('2026-12-01T20:30');
    expect(dueFireKey(weekly([0, 6]), at('2026-12-01T17:31:00Z'))).toBeNull();
    const once = { ...base, time: '20:30', repeat: 'once', date: '2026-12-01' } as const;
    expect(dueFireKey(once, at('2026-12-01T17:31:00Z'))).toBe('2026-12-01T20:30');
    expect(dueFireKey(once, at('2026-12-02T17:31:00Z'))).toBeNull();
  });

  it('ignores disabled reminders and unknown time zones', () => {
    const r = { ...base, time: '20:30', repeat: 'daily' } as const;
    expect(dueFireKey({ ...r, enabled: false }, at('2026-12-01T17:31:00Z'))).toBeNull();
    expect(dueFireKey({ ...r, timezone: 'Mars/Base' }, at('2026-12-01T17:31:00Z'))).toBeNull();
  });
});

describe('reminders: running them', () => {
  const db = () => createDb(env.DB);
  const insert = (
    userId: string,
    fields: { time: string; repeat: string; date?: string; weekdays?: number[]; tz?: string },
  ) =>
    env.DB.prepare(
      'insert into reminders (id, user_id, pattern_id, title, time, repeat, weekdays_json, date, timezone, enabled, created_at) values (?, ?, null, ?, ?, ?, ?, ?, ?, 1, ?)',
    )
      .bind(
        crypto.randomUUID(),
        userId,
        'Finish the ears',
        fields.time,
        fields.repeat,
        JSON.stringify(fields.weekdays ?? []),
        fields.date ?? null,
        fields.tz ?? 'Asia/Riyadh',
        new Date().toISOString(),
      )
      .run();
  const count = (userId: string) =>
    env.DB.prepare("select count(*) n from notifications where user_id = ? and kind = 'reminder'")
      .bind(userId)
      .first<{ n: number }>();
  const NOW = new Date('2026-12-01T17:32:00Z'); // 20:32 in Riyadh

  it('creates one notification per occurrence, even when the cron runs several times', async () => {
    const reader = await registerReader();
    await insert(reader.userId, { time: '20:30', repeat: 'daily' });
    expect(await runReminders(db(), NOW)).toEqual({ fired: 1 });
    expect(await runReminders(db(), new Date(NOW.getTime() + 5 * 60_000))).toEqual({ fired: 0 });
    expect((await count(reader.userId))?.n).toBe(1);
    // the next day's occurrence is a new one
    expect(await runReminders(db(), new Date(NOW.getTime() + 86_400_000))).toEqual({ fired: 1 });
  });

  it('survives concurrent runs without duplicating', async () => {
    const reader = await registerReader();
    await insert(reader.userId, { time: '20:30', repeat: 'daily' });
    await Promise.all([runReminders(db(), NOW), runReminders(db(), NOW), runReminders(db(), NOW)]);
    expect((await count(reader.userId))?.n).toBe(1);
  });

  it('switches a one-off reminder off after it fired', async () => {
    const reader = await registerReader();
    await insert(reader.userId, { time: '20:30', repeat: 'once', date: '2026-12-01' });
    await runReminders(db(), NOW);
    expect(
      (
        await env.DB.prepare('select enabled from reminders where user_id = ?')
          .bind(reader.userId)
          .first<{ enabled: number }>()
      )?.enabled,
    ).toBe(0);
  });

  it('respects the reminders preference and suspended accounts', async () => {
    const off = await registerReader();
    await env.DB.prepare(
      'insert into notification_preferences (user_id, new_patterns, reminders, announcements) values (?, 1, 0, 1)',
    )
      .bind(off.userId)
      .run();
    await insert(off.userId, { time: '20:30', repeat: 'daily' });
    const suspended = await registerReader();
    await env.DB.prepare("update users set status = 'suspended' where id = ?")
      .bind(suspended.userId)
      .run();
    await insert(suspended.userId, { time: '20:30', repeat: 'daily' });
    expect((await runReminders(db(), NOW)).fired).toBe(0);
    expect((await count(off.userId))?.n).toBe(0);
    expect((await count(suspended.userId))?.n).toBe(0);
  });

  it('writes the notification in the reader’s language', async () => {
    const reader = await registerReader();
    await env.DB.prepare("update users set locale = 'ar' where id = ?").bind(reader.userId).run();
    await insert(reader.userId, { time: '20:30', repeat: 'daily' });
    await runReminders(db(), NOW);
    const row = await env.DB.prepare(
      "select title, body from notifications where user_id = ? and kind = 'reminder'",
    )
      .bind(reader.userId)
      .first<{ title: string; body: string }>();
    expect(row?.title).toBe('Finish the ears');
    expect(row?.body).toMatch(/[؀-ۿ]/);
  });
});
