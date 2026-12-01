/**
 * Sample sign-in shown ONLY while `env.apiMode === 'mock'`. They come from `MOCK_CREDENTIALS` in the mock API and
 * never work against a real API. The mock entry is imported lazily so real-API builds do not ship it.
 */
export interface PrototypeCredentials {
  email: string;
  password: string;
}

export async function loadPrototypeAdminCredentials(): Promise<PrototypeCredentials> {
  const { MOCK_CREDENTIALS } = await import('@amigurumi/api-client/mock');
  const { email, password } = MOCK_CREDENTIALS.admins.owner;
  return { email, password };
}
