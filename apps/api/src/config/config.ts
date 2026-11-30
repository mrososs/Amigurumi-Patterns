import { z } from 'zod';
import type { Bindings } from '../env.ts';

const ConfigSchema = z.object({
  environment: z.enum(['local', 'staging', 'production']),
  allowedOrigins: z.array(z.string()),
  mediaPublicBaseUrl: z.string(),
  jwtIssuer: z.string().min(1),
  jwtAudience: z.string().min(1),
  appBaseUrl: z.string(),
  emailMode: z.enum(['outbox', 'provider']),
  jwtSigningKey: z.string().min(32, 'JWT_SIGNING_KEY must be at least 32 characters'),
  adminSessionPepper: z.string().min(16),
  betterAuthSecret: z.string().min(32),
  passwordIterations: z.number().int().min(10_000).max(100_000),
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
  const parsed = ConfigSchema.parse({
    environment: env.ENVIRONMENT,
    allowedOrigins: env.ALLOWED_ORIGINS.split(',')
      .map((o) => o.trim())
      .filter(Boolean),
    mediaPublicBaseUrl: env.MEDIA_PUBLIC_BASE_URL,
    jwtIssuer: env.JWT_ISSUER,
    jwtAudience: env.JWT_AUDIENCE,
    appBaseUrl: env.APP_BASE_URL,
    emailMode: env.EMAIL_MODE,
    jwtSigningKey: env.JWT_SIGNING_KEY,
    adminSessionPepper: env.ADMIN_SESSION_PEPPER,
    betterAuthSecret: env.BETTER_AUTH_SECRET,
    passwordIterations: Number(env.PASSWORD_PBKDF2_ITERATIONS ?? 100_000),
  });
  const config: AppConfig = {
    ...parsed,
    validateResponses: parsed.environment === 'local',
    isProduction: parsed.environment === 'production',
  };
  cached = { source: env, config };
  return config;
}
