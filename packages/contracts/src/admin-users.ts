import { z } from 'zod';
import { IdSchema, IsoDateTimeSchema, LocaleSchema, named, paginated } from './common.ts';
import { AdminRoleSchema, UserStatusSchema } from './auth.ts';

/**
 * What an administrator may see about a reader: account facts and aggregate counts only.
 * Notes, highlights, reading positions and favourites are never included.
 */
export const ManagedUserSchema = named(
  'ManagedUser',
  z.strictObject({
    id: IdSchema,
    email: z.email().max(254),
    displayName: z.string(),
    locale: LocaleSchema,
    status: UserStatusSchema,
    createdAt: IsoDateTimeSchema,
    lastActiveAt: IsoDateTimeSchema.nullable(),
    completedPatterns: z.number().int().min(0),
  }),
);
export type ManagedUser = z.infer<typeof ManagedUserSchema>;

export const ManagedUserPageSchema = paginated('ManagedUserPage', ManagedUserSchema);

export const ManagedUserListQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().max(100).optional(),
  status: UserStatusSchema.optional(),
  locale: LocaleSchema.optional(),
});

export const UpdateUserStatusRequestSchema = named(
  'UpdateUserStatusRequest',
  z.strictObject({ status: z.enum(['active', 'suspended']) }),
);

export const InviteAdminRequestSchema = named(
  'InviteAdminRequest',
  z.strictObject({
    email: z.email().max(254),
    displayName: z.string().min(1).max(80),
    role: AdminRoleSchema,
  }),
);
export const UpdateAdminRequestSchema = named(
  'UpdateAdminRequest',
  z.strictObject({
    role: AdminRoleSchema.optional(),
    status: z.enum(['active', 'disabled']).optional(),
  }),
);
