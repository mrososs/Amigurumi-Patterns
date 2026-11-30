import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { eq } from 'drizzle-orm';
import type { Context } from 'hono';
import type { AuthTokens, User } from '@amigurumi/contracts';
import { accounts, refreshTokens, sessions, users, verifications } from '@amigurumi/database';
import type { AppEnv } from '../env.ts';
import { signAccessToken, randomToken, sha256Hex } from '../security/crypto.ts';
import { createPasswordHasher } from '../security/password.ts';
import { nowIso, uuidv7 } from '../utils/ids.ts';
import { sendEmail } from './email.ts';
import { asLocale, renderEmail } from './email-templates.ts';

export const ACCESS_TTL_MS = 15 * 60 * 1000;
export const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const BA_BASE_PATH = '/api/v1/_ba';

/**
 * Better Auth owns credentials, users, sessions and verification records (tables `users`, `accounts`, `sessions`, `verifications`).
 * The mobile token pair of docs/integration/AUTH-FLOW.md is layered on top: the JWT carries the Better Auth session id,
 * and rotating refresh tokens live in `refresh_tokens`. Created per request, and only on routes that need it, to keep CPU low.
 */
export function createAuth(c: Context<AppEnv>) {
  const { config, db } = c.var;
  const hasher = createPasswordHasher(config.passwordIterations, config.passwordPepper);
  const origin = new URL(c.req.url).origin;

  return betterAuth({
    appName: 'Amigurumi Patterns',
    secret: config.betterAuthSecret,
    baseURL: origin,
    basePath: BA_BASE_PATH,
    trustedOrigins: config.allowedOrigins,
    database: drizzleAdapter(db, {
      provider: 'sqlite',
      schema: { users, sessions, accounts, verifications },
      transaction: false, // D1 has no interactive transactions
    }),
    user: {
      modelName: 'users',
      additionalFields: {
        locale: { type: 'string', required: false, defaultValue: 'ar', input: true },
        status: { type: 'string', required: false, defaultValue: 'active', input: false },
        avatarMediaId: { type: 'string', required: false, input: false },
        // The moment the address was verified (Better Auth itself only keeps a boolean). Filled by the hook below.
        emailVerifiedAt: { type: 'date', required: false, input: false },
      },
    },
    session: { modelName: 'sessions', expiresIn: REFRESH_TTL_MS / 1000 },
    account: { modelName: 'accounts' },
    verification: { modelName: 'verifications' },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 10,
      maxPasswordLength: 128,
      autoSignIn: true,
      requireEmailVerification: false, // verification email is sent, but not required to read (see docs/backend/AUTHENTICATION.md)
      revokeSessionsOnPasswordReset: true,
      resetPasswordTokenExpiresIn: 30 * 60,
      password: {
        hash: (password) => hasher.hash(password),
        verify: (input) => hasher.verify(input),
      },
      sendResetPassword: async ({ user, token }) => {
        const link = `${config.appBaseUrl}/reset-password?token=${encodeURIComponent(token)}`;
        await sendEmail(db, config, {
          to: user.email,
          ...renderEmail('reset-password', asLocale((user as { locale?: unknown }).locale), link),
        });
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      expiresIn: 24 * 60 * 60,
      sendVerificationEmail: async ({ user, token }) => {
        // The link opens the mobile app (deep link); the app posts the token to POST /auth/verify-email.
        const link = `${config.appBaseUrl}/verify-email?token=${encodeURIComponent(token)}`;
        await sendEmail(db, config, {
          to: user.email,
          ...renderEmail('verify-email', asLocale((user as { locale?: unknown }).locale), link),
        });
      },
    },
    databaseHooks: {
      user: {
        update: {
          // Record WHEN the address was verified, instead of deriving it from an unrelated column.
          before: (data) =>
            Promise.resolve(
              data.emailVerified === true
                ? { data: { ...data, emailVerifiedAt: new Date() } }
                : { data },
            ),
        },
      },
    },
    advanced: {
      database: { generateId: () => uuidv7() },
      ipAddress: { ipAddressHeaders: ['cf-connecting-ip'] },
    },
    rateLimit: { enabled: false }, // routes use our own D1 limiter
    // Better Auth logs failed queries together with their parameters (email addresses, names). Replace its logger with
    // one that emits only the level and the first line of the message: never the extra arguments.
    logger: {
      level: 'error',
      log: (level, message) => {
        console.error(
          JSON.stringify({
            level,
            msg: 'better_auth',
            message: String(message).split('\n')[0]?.slice(0, 120),
          }),
        );
      },
    },
  });
}

export type Auth = ReturnType<typeof createAuth>;

export function toUser(row: typeof users.$inferSelect): User {
  return {
    id: row.id,
    email: row.email,
    displayName: row.name,
    avatarMediaId: row.avatarMediaId,
    locale: row.locale,
    status: row.status,
    emailVerifiedAt: row.emailVerifiedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

/** Issues a 15-minute access JWT and a single-use refresh token bound to the Better Auth session (its "family"). */
export async function issueTokens(
  c: Context<AppEnv>,
  userId: string,
  sessionId: string,
): Promise<AuthTokens> {
  const { config, db } = c.var;
  const now = Date.now();
  const accessExp = now + ACCESS_TTL_MS;
  const refreshExp = now + REFRESH_TTL_MS;
  const accessToken = await signAccessToken(
    {
      iss: config.jwtIssuer,
      aud: config.jwtAudience,
      sub: userId,
      sid: sessionId,
      iat: Math.floor(now / 1000),
      exp: Math.floor(accessExp / 1000),
    },
    config.jwtSigningKey,
  );
  const refreshToken = randomToken(32);
  await db.insert(refreshTokens).values({
    id: uuidv7(),
    userId,
    sessionId,
    familyId: sessionId,
    tokenHash: await sha256Hex(refreshToken),
    expiresAt: new Date(refreshExp).toISOString(),
    createdAt: nowIso(),
  });
  return {
    accessToken,
    accessTokenExpiresAt: new Date(accessExp).toISOString(),
    refreshToken,
    refreshTokenExpiresAt: new Date(refreshExp).toISOString(),
  };
}

export async function sessionIdForToken(c: Context<AppEnv>, token: string): Promise<string | null> {
  const [row] = await c.var.db
    .select({ id: sessions.id })
    .from(sessions)
    .where(eq(sessions.token, token))
    .limit(1);
  return row?.id ?? null;
}
