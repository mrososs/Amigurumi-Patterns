import { z } from 'zod';
import type { Bindings } from '../env.ts';

const flag = (value: string | undefined) => value === 'true';

const ConfigSchema = z
  .object({
    environment: z.enum(['local', 'staging', 'production']),
    allowedOrigins: z.array(z.string()),
    adminOrigins: z.array(z.string()),
    mediaPublicBaseUrl: z.string(),
    jwtIssuer: z.string().min(1),
    jwtAudience: z.string().min(1),
    appBaseUrl: z.string(),
    jwtSigningKey: z.string().min(32, 'JWT_SIGNING_KEY must be at least 32 characters'),
    adminSessionPepper: z.string().min(16),
    betterAuthSecret: z.string().min(32),
    passwordPepper: z.string().min(32).optional(),
    passwordIterations: z.number().int().min(10_000).max(100_000),
    rateLimitMultiplier: z.number().int().min(1).max(10),
    emailMode: z.enum(['outbox', 'resend']),
    emailDeliveryEnabled: z.boolean(),
    emailFrom: z.string().optional(),
    emailAllowedRecipients: z.array(z.string()),
    resendApiKey: z.string().optional(),
    pushDeliveryEnabled: z.boolean(),
    fcmServiceAccount: z.string().optional(),
    pushTokenKey: z.string().min(32).optional(),
  })
  .superRefine((c, ctx) => {
    const bad = (path: string, message: string) => {
      ctx.addIssue({ code: 'custom', path: [path], message });
    };
    // The admin cookie must never be drivable from the mobile app's WebView origins.
    for (const origin of c.adminOrigins) {
      if (
        /^(capacitor|ionic|file):/.test(origin) ||
        origin === 'https://localhost' ||
        origin === '*'
      ) {
        bad('ADMIN_ALLOWED_ORIGINS', `ADMIN_ALLOWED_ORIGINS must not contain ${origin}`);
      }
    }
    if (c.environment !== 'local' && !c.passwordPepper)
      bad('PASSWORD_PEPPER', 'PASSWORD_PEPPER is required outside local');
    if (c.environment === 'production' && c.rateLimitMultiplier !== 1) {
      bad('RATE_LIMIT_MULTIPLIER', 'RATE_LIMIT_MULTIPLIER must be 1 in production');
    }
    // Real delivery can only be switched on together with everything it needs.
    if (c.emailDeliveryEnabled) {
      if (c.emailMode !== 'resend')
        bad('EMAIL_MODE', 'EMAIL_DELIVERY_ENABLED=true needs EMAIL_MODE=resend');
      if (!c.resendApiKey) bad('RESEND_API_KEY', 'RESEND_API_KEY is required to send email');
      if (!c.emailFrom) bad('EMAIL_FROM', 'EMAIL_FROM is required to send email');
      if (c.environment !== 'production' && c.emailAllowedRecipients.length === 0) {
        bad('EMAIL_ALLOWED_RECIPIENTS', 'EMAIL_ALLOWED_RECIPIENTS is mandatory outside production');
      }
    }
    if (c.pushDeliveryEnabled) {
      if (!c.fcmServiceAccount)
        bad('FCM_SERVICE_ACCOUNT', 'FCM_SERVICE_ACCOUNT is required to send push');
      if (!c.pushTokenKey) bad('PUSH_TOKEN_KEY', 'PUSH_TOKEN_KEY is required to send push');
    }
  });

export type AppConfig = z.infer<typeof ConfigSchema> & {
  /** Validate every response against its contract schema (local and tests only). */
  validateResponses: boolean;
  isProduction: boolean;
};

let cached: { source: Bindings; config: AppConfig } | undefined;

/** Parses and validates the Worker environment once per isolate. Fails with a clear error, never with a partial config. */
export function loadConfig(env: Bindings): AppConfig {
  if (cached?.source === env) return cached.config;
  const list = (value: string | undefined) =>
    (value ?? '')
      .split(',')
      .map((v) => v.trim())
      .filter(Boolean);
  const parsed = ConfigSchema.parse({
    environment: env.ENVIRONMENT,
    allowedOrigins: list(env.ALLOWED_ORIGINS),
    adminOrigins: list(env.ADMIN_ALLOWED_ORIGINS),
    mediaPublicBaseUrl: env.MEDIA_PUBLIC_BASE_URL,
    jwtIssuer: env.JWT_ISSUER,
    jwtAudience: env.JWT_AUDIENCE,
    appBaseUrl: env.APP_BASE_URL,
    jwtSigningKey: env.JWT_SIGNING_KEY,
    adminSessionPepper: env.ADMIN_SESSION_PEPPER,
    betterAuthSecret: env.BETTER_AUTH_SECRET,
    passwordPepper: env.PASSWORD_PEPPER || undefined,
    passwordIterations: Number(env.PASSWORD_PBKDF2_ITERATIONS ?? 100_000),
    rateLimitMultiplier: Number(env.RATE_LIMIT_MULTIPLIER ?? 1),
    emailMode: env.EMAIL_MODE === 'provider' ? 'resend' : env.EMAIL_MODE,
    emailDeliveryEnabled: flag(env.EMAIL_DELIVERY_ENABLED),
    emailFrom: env.EMAIL_FROM || undefined,
    emailAllowedRecipients: list(env.EMAIL_ALLOWED_RECIPIENTS),
    resendApiKey: env.RESEND_API_KEY || undefined,
    pushDeliveryEnabled: flag(env.PUSH_DELIVERY_ENABLED),
    fcmServiceAccount: env.FCM_SERVICE_ACCOUNT || undefined,
    pushTokenKey: env.PUSH_TOKEN_KEY || undefined,
  });
  const config: AppConfig = {
    ...parsed,
    validateResponses: parsed.environment === 'local',
    isProduction: parsed.environment === 'production',
  };
  cached = { source: env, config };
  return config;
}
