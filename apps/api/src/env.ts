import type { Db } from './db/client.ts';
import type { AppConfig } from './config/config.ts';

/** Worker bindings, variables and secrets. Names are fixed in docs/integration/ENVIRONMENT-VARIABLES.md. */
export interface Bindings {
  DB: D1Database;
  /** Optional: R2 is not enabled on the account yet. Media routes answer 503 without it. */
  MEDIA?: R2Bucket;
  ENVIRONMENT: string;
  ALLOWED_ORIGINS: string;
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
}

export interface AppEnv {
  Bindings: Bindings;
  Variables: Variables;
}
