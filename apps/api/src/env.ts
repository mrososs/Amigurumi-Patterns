import type { Db } from './db/client.ts';
import type { AppConfig } from './config/config.ts';

/** Worker bindings, variables and secrets. Names are fixed in docs/integration/ENVIRONMENT-VARIABLES.md. */
export interface Bindings {
  DB: D1Database;
  /** Optional: R2 is not enabled on the account yet. Media routes answer 503 without it. */
  MEDIA?: R2Bucket;
  ENVIRONMENT: string;
  ALLOWED_ORIGINS: string;
  /** Origins of the admin dashboard only; never includes the mobile app's WebView origins. */
  ADMIN_ALLOWED_ORIGINS?: string;
  MEDIA_PUBLIC_BASE_URL: string;
  JWT_ISSUER: string;
  JWT_AUDIENCE: string;
  APP_BASE_URL: string;
  EMAIL_MODE: string;
  /** Secrets */
  JWT_SIGNING_KEY: string;
  ADMIN_SESSION_PEPPER: string;
  BETTER_AUTH_SECRET: string;
  /** Optional tuning (see security/password.ts). */
  PASSWORD_PBKDF2_ITERATIONS?: string;
  /** Secret pepper for password hashing (required outside local). */
  PASSWORD_PEPPER?: string;
  /** 1-10, staging only (must be 1 in production). */
  RATE_LIMIT_MULTIPLIER?: string;
  EMAIL_DELIVERY_ENABLED?: string;
  EMAIL_FROM?: string;
  EMAIL_ALLOWED_RECIPIENTS?: string;
  RESEND_API_KEY?: string;
  PUSH_DELIVERY_ENABLED?: string;
  FCM_SERVICE_ACCOUNT?: string;
  PUSH_TOKEN_KEY?: string;
}

export interface UserPrincipal {
  kind: 'user';
  userId: string;
  sessionId: string;
}

export interface AdminPrincipal {
  kind: 'admin';
  adminId: string;
  role: 'owner' | 'editor' | 'analyst';
  sessionId: string;
}

export type Principal = UserPrincipal | AdminPrincipal;

export interface Variables {
  requestId: string;
  db: Db;
  config: AppConfig;
  principal: Principal | null;
  /** A handler may pick another 2xx declared by its route (e.g. 200 vs 201 for an idempotent create). */
  successStatus?: 200 | 201;
}

export interface AppEnv {
  Bindings: Bindings;
  Variables: Variables;
}
