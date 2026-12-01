import { eq } from 'drizzle-orm';
import type { Context } from 'hono';
import { userAvatars, users } from '@amigurumi/database';
import type { AppEnv } from '../env.ts';

/** Deletes the avatar row, its R2 object and the user's pointer to it. Safe to call when there is none. */
export async function removeAvatar(c: Context<AppEnv>, userId: string): Promise<void> {
  const [row] = await c.var.db
    .select()
    .from(userAvatars)
    .where(eq(userAvatars.userId, userId))
    .limit(1);
  if (!row) return;
  await c.env.MEDIA?.delete(row.r2Key);
  await c.var.db.delete(userAvatars).where(eq(userAvatars.id, row.id));
  await c.var.db
    .update(users)
    .set({ avatarMediaId: null, updatedAt: new Date() })
    .where(eq(users.id, userId));
}
