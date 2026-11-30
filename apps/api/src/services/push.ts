import { and, eq, gt, inArray, isNotNull, sql } from 'drizzle-orm';
import {
  devices,
  notificationDeliveries,
  notificationPreferences,
  notifications,
} from '@amigurumi/database';
import type { AppConfig } from '../config/config.ts';
import type { Db } from '../db/client.ts';
import { nowIso, uuidv7 } from '../utils/ids.ts';
import { REMINDER_PUSH } from './email-templates.ts';

/**
 * Push delivery (Firebase Cloud Messaging HTTP v1). Everything here is inert until PUSH_DELIVERY_ENABLED=true, which the
 * configuration only permits together with FCM_SERVICE_ACCOUNT and PUSH_TOKEN_KEY.
 *
 * Privacy: raw push tokens are stored only as AES-GCM ciphertext (key in a secret), the token hash stays the identity.
 * A reminder push carries generic text, never the reader's own reminder title.
 */

// ── token encryption ──────────────────────────────────────────────────────

const b64 = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes));
const unb64 = (text: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

async function aesKey(secret: string, usage: ('encrypt' | 'decrypt')[]): Promise<CryptoKey> {
  // Derive a fixed 256-bit key from the secret so any sufficiently long secret works.
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret));
  return crypto.subtle.importKey('raw', digest, 'AES-GCM', false, usage);
}

export async function encryptToken(token: string, secret: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    await aesKey(secret, ['encrypt']),
    new TextEncoder().encode(token),
  );
  return `v1.${b64(iv)}.${b64(new Uint8Array(cipher))}`;
}

/** Returns null for anything that is not a valid ciphertext under this key (wrong key, tampering, wrong format). */
export async function decryptToken(value: string, secret: string): Promise<string | null> {
  const [version, iv, cipher] = value.split('.');
  if (version !== 'v1' || !iv || !cipher) return null;
  try {
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: unb64(iv) },
      await aesKey(secret, ['decrypt']),
      unb64(cipher),
    );
    return new TextDecoder().decode(plain);
  } catch {
    return null;
  }
}

// ── FCM client ────────────────────────────────────────────────────────────

export type SendOutcome = 'sent' | 'invalid-token' | 'transient' | 'failed';

export interface PushMessage {
  title: string;
  body: string;
  data: Record<string, string>;
}

export interface PushClient {
  send(token: string, message: PushMessage): Promise<SendOutcome>;
}

interface ServiceAccount {
  client_email: string;
  private_key: string;
  project_id: string;
}

const SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';

const urlB64 = (input: string | Uint8Array): string =>
  b64(typeof input === 'string' ? new TextEncoder().encode(input) : input)
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');

async function signServiceJwt(account: ServiceAccount, nowSec: number): Promise<string> {
  const pem = account.private_key
    .replace(/-----(BEGIN|END) PRIVATE KEY-----/g, '')
    .replace(/\s+/g, '');
  const key = await crypto.subtle.importKey(
    'pkcs8',
    unb64(pem),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const header = urlB64(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = urlB64(
    JSON.stringify({
      iss: account.client_email,
      scope: SCOPE,
      aud: TOKEN_URL,
      iat: nowSec,
      exp: nowSec + 3600,
    }),
  );
  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    key,
    new TextEncoder().encode(`${header}.${claims}`),
  );
  return `${header}.${claims}.${urlB64(new Uint8Array(signature))}`;
}

export function createFcmClient(
  serviceAccountJson: string,
  fetcher: typeof fetch = fetch,
): PushClient {
  const account = JSON.parse(serviceAccountJson) as ServiceAccount;
  let cached: { token: string; expiresAt: number } | undefined;

  async function accessToken(): Promise<string | null> {
    const nowSec = Math.floor(Date.now() / 1000);
    if (cached && cached.expiresAt - 60 > nowSec) return cached.token;
    const assertion = await signServiceJwt(account, nowSec);
    const response = await fetcher(TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion,
      }),
    });
    if (!response.ok) return null;
    const json = await response.json<{ access_token?: string; expires_in?: number }>();
    if (!json.access_token) return null;
    cached = { token: json.access_token, expiresAt: nowSec + (json.expires_in ?? 3600) };
    return cached.token;
  }

  return {
    async send(token, message) {
      const bearer = await accessToken();
      if (!bearer) return 'failed';
      const response = await fetcher(
        `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(account.project_id)}/messages:send`,
        {
          method: 'POST',
          headers: { authorization: `Bearer ${bearer}`, 'content-type': 'application/json' },
          body: JSON.stringify({
            message: {
              token,
              notification: { title: message.title, body: message.body },
              data: message.data,
              android: { priority: 'HIGH' },
            },
          }),
        },
      );
      if (response.ok) return 'sent';
      if (response.status === 404) return 'invalid-token'; // UNREGISTERED
      if (response.status === 429 || response.status >= 500) return 'transient';
      return 'failed';
    },
  };
}

// ── dispatch ──────────────────────────────────────────────────────────────

/** Worker subrequest budget: Workers Free allows 50 per invocation, so a single run sends at most this many pushes. */
export const PUSH_MAX_PER_RUN = 40;
const LOOKBACK_MS = 24 * 3_600_000;

const PREFERENCE = {
  'new-pattern': notificationPreferences.newPatterns,
  announcement: notificationPreferences.announcements,
  reminder: notificationPreferences.reminders,
} as const;

/**
 * Sends the push for recent in-app notifications that have none yet. Idempotent: every notification that was attempted
 * (sent, or permanently failed) gets exactly one `push` delivery row, so a second run never repeats it. Transient failures
 * leave no row and are retried by the next run until the 24 h window closes.
 */
export async function dispatchPush(
  db: Db,
  config: AppConfig,
  client: PushClient,
): Promise<{ attempted: number; sent: number }> {
  if (!config.pushDeliveryEnabled || !config.pushTokenKey) return { attempted: 0, sent: 0 };

  const since = new Date(Date.now() - LOOKBACK_MS).toISOString();
  const pending = await db
    .select()
    .from(notifications)
    .where(
      and(
        gt(notifications.createdAt, since),
        inArray(notifications.kind, ['new-pattern', 'announcement', 'reminder']),
        sql`not exists (select 1 from notification_deliveries d where d.notification_id = ${notifications.id} and d.channel = 'push')`,
        sql`exists (select 1 from devices dv where dv.user_id = ${notifications.userId} and dv.token_ciphertext is not null)`,
      ),
    )
    .limit(PUSH_MAX_PER_RUN);

  let attempted = 0;
  let sent = 0;
  for (const note of pending) {
    if (attempted >= PUSH_MAX_PER_RUN) break;
    const kind = note.kind as keyof typeof PREFERENCE;
    const [pref] = await db
      .select({ enabled: PREFERENCE[kind] })
      .from(notificationPreferences)
      .where(eq(notificationPreferences.userId, note.userId));
    if (pref && !pref.enabled) {
      await record(db, note.id, 'skipped', 'preference off');
      continue;
    }
    const userDevices = await db
      .select()
      .from(devices)
      .where(and(eq(devices.userId, note.userId), isNotNull(devices.tokenCiphertext)))
      .limit(3);
    let delivered = 0;
    let transient = false;
    for (const device of userDevices) {
      if (!device.tokenCiphertext) continue;
      const token = await decryptToken(device.tokenCiphertext, config.pushTokenKey);
      if (!token) {
        await db
          .delete(devices)
          .where(and(eq(devices.userId, device.userId), eq(devices.tokenHash, device.tokenHash)));
        continue;
      }
      attempted += 1;
      const outcome = await client.send(token, messageFor(note, device.locale));
      if (outcome === 'sent') delivered += 1;
      else if (outcome === 'invalid-token') {
        await db
          .delete(devices)
          .where(and(eq(devices.userId, device.userId), eq(devices.tokenHash, device.tokenHash)));
      } else if (outcome === 'transient') transient = true;
    }
    if (delivered > 0) {
      sent += 1;
      await record(db, note.id, 'sent', `${delivered} device(s)`);
    } else if (!transient) {
      await record(db, note.id, 'failed', 'no deliverable device');
    }
  }
  return { attempted, sent };
}

function messageFor(note: typeof notifications.$inferSelect, locale: 'ar' | 'en'): PushMessage {
  const data: Record<string, string> = { kind: note.kind, notificationId: note.id };
  if (note.patternId) data.patternId = note.patternId;
  if (note.kind === 'reminder') return { ...REMINDER_PUSH[locale], data };
  return { title: note.title, body: note.body, data };
}

const record = (
  db: Db,
  notificationId: string,
  status: 'sent' | 'failed' | 'skipped',
  detail: string,
) =>
  db.insert(notificationDeliveries).values({
    id: uuidv7(),
    broadcastId: null,
    notificationId,
    channel: 'push',
    status,
    detail,
    createdAt: nowIso(),
  });
