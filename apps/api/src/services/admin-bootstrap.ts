import { createPasswordHasher } from '../security/password.ts';
import { nowIso, uuidv7 } from '../utils/ids.ts';

/**
 * Core of `pnpm admin:bootstrap`: pure functions that validate input and produce SQL. No I/O, no secrets in output.
 * The CLI wraps these with a hidden password prompt; tests exercise them directly.
 *
 * The hash is the un-peppered (legacy) format on purpose: the bootstrap command runs on a developer machine and never sees
 * the Worker's secret PASSWORD_PEPPER. The first successful login upgrades the stored hash to the peppered format.
 */
export const BOOTSTRAP_MIN_PASSWORD = 12;
export const BOOTSTRAP_ITERATIONS = 100_000;

const EMAIL = /^[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,}$/;
const COMMON = new Set([
  'password1234',
  'administrator',
  'qwertyuiop12',
  '123456789012',
  'letmein12345',
  'changeme1234',
]);

export type BootstrapRole = 'owner' | 'editor' | 'analyst';
export type BootstrapMode = 'create' | 'reset-password';

export function checkEmail(email: string): string | null {
  return EMAIL.test(email) ? null : 'Enter a valid email address';
}

/** Problems with a candidate password, empty when acceptable. Messages never echo the password. */
export function checkBootstrapPassword(password: string, email: string): string[] {
  const problems: string[] = [];
  if (password.length < BOOTSTRAP_MIN_PASSWORD)
    problems.push(`Use at least ${BOOTSTRAP_MIN_PASSWORD} characters`);
  if (password.length > 128) problems.push('Use at most 128 characters');
  const local = email.split('@')[0]?.toLowerCase() ?? '';
  if (local.length >= 4 && password.toLowerCase().includes(local))
    problems.push('Do not include your email name');
  if (COMMON.has(password.toLowerCase())) problems.push('That password is too common');
  if (/^(.)\1+$/.test(password)) problems.push('Do not repeat a single character');
  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(password)).length;
  if (classes < 2 && password.length < 16)
    problems.push('Mix letters with digits or symbols (or use 16+ characters)');
  return problems;
}

const quote = (value: string) => `'${value.replace(/'/g, "''")}'`;

export interface BootstrapInput {
  email: string;
  displayName: string;
  password: string;
  role?: BootstrapRole;
  mode?: BootstrapMode;
  now?: string;
}

/** SQL statements for D1. Throws for invalid input; the password itself is never part of the output. */
export async function buildBootstrapSql(input: BootstrapInput): Promise<string[]> {
  const email = input.email.trim().toLowerCase();
  const emailProblem = checkEmail(email);
  if (emailProblem) throw new Error(emailProblem);
  const problems = checkBootstrapPassword(input.password, email);
  if (problems.length > 0) throw new Error(problems.join('; '));
  const name = input.displayName.trim();
  if (!name || name.length > 80) throw new Error('Display name must be 1-80 characters');

  const hash = await createPasswordHasher(BOOTSTRAP_ITERATIONS).hash(input.password);
  const now = input.now ?? nowIso();

  if ((input.mode ?? 'create') === 'reset-password') {
    return [
      `UPDATE admin_users SET password_hash = ${quote(hash)}, status = 'active' WHERE email = ${quote(email)};`,
      // every existing session of that administrator ends
      `UPDATE admin_sessions SET revoked_at = ${quote(now)} WHERE revoked_at IS NULL AND admin_id IN (SELECT id FROM admin_users WHERE email = ${quote(email)});`,
    ];
  }
  const role = input.role ?? 'owner';
  return [
    `INSERT INTO admin_users (id, email, password_hash, display_name, role, status, created_at) VALUES (${quote(uuidv7())}, ${quote(email)}, ${quote(hash)}, ${quote(name)}, ${quote(role)}, 'active', ${quote(now)});`,
  ];
}

/** The read-only query used to verify the result (role and status only). */
export const verifyQuery = (email: string) =>
  `SELECT email, role, status FROM admin_users WHERE email = ${quote(email.trim().toLowerCase())};`;
