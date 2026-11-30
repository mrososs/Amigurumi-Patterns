import { parseClientEnv } from '@amigurumi/contracts';

/** The only module that reads `import.meta.env`. Validated once at start-up. */
export const env = parseClientEnv(import.meta.env);
