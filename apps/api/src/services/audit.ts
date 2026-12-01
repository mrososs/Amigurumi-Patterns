import { auditLogs } from '@amigurumi/database';
import type { Context } from 'hono';
import type { AppEnv } from '../env.ts';
import { nowIso, uuidv7 } from '../utils/ids.ts';

/**
 * Records an administrative action. `detail` must be small, non-sensitive facts (ids, status changes, counts):
 * never passwords, tokens, article bodies, or any reader-private content.
 */
export async function audit(
  c: Context<AppEnv>,
  adminId: string,
  action: string,
  targetType: string,
  targetId: string | null,
  detail: Record<string, string | number | boolean | null> = {},
): Promise<void> {
  await c.var.db.insert(auditLogs).values({
    id: uuidv7(),
    adminId,
    action,
    targetType,
    targetId,
    detailJson: JSON.stringify(detail),
    requestId: c.var.requestId,
    createdAt: nowIso(),
  });
}
