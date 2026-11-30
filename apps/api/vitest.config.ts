import { fileURLToPath } from 'node:url';
import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

// Tests run inside the Workers runtime (workerd) against a real, in-memory D1 and R2 provided by miniflare.
// They are local integration tests: no network, no Cloudflare account, synthetic data only.
export default defineConfig(async () => {
  const migrations = await readD1Migrations(
    fileURLToPath(
      new URL('../../packages/database/migrations', import.meta.url) as unknown as string,
    ),
  );
  return {
    plugins: [
      cloudflareTest({
        wrangler: { configPath: './wrangler.jsonc' },
        miniflare: {
          bindings: {
            TEST_MIGRATIONS: migrations,
            PASSWORD_PBKDF2_ITERATIONS: '10000', // fast hashing in tests only
            PASSWORD_PEPPER: 'test-only-password-pepper-0123456789abcdef0123456789',
            // Throwaway values for tests only.
            JWT_SIGNING_KEY: 'test-only-jwt-signing-key-0123456789abcdef0123456789abcdef',
            ADMIN_SESSION_PEPPER: 'test-only-admin-pepper-0123456789abcdef',
            BETTER_AUTH_SECRET: 'test-only-better-auth-secret-0123456789abcdef0123',
          },
        },
      }),
    ],
    test: {
      include: ['tests/**/*.test.ts'],
      setupFiles: ['./tests/setup.ts'],
      testTimeout: 20_000,
    },
  };
});
