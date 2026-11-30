import { parseClientEnv } from '@amigurumi/contracts';

/**
 * The only module that reads `import.meta.env`. Parsed and validated once at start-up
 * (`VITE_API_MODE`, `VITE_API_BASE_URL`); everything else imports `env` from here.
 */
export const env = parseClientEnv(import.meta.env);
