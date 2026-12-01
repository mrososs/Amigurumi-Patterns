import { z } from 'zod';
import { IdSchema, IsoDateTimeSchema, LocaleSchema, named } from './common.ts';

export const PasswordSchema = z.string().min(10).max(128);

export const UserStatusSchema = z.enum(['active', 'suspended', 'deleted']);

export const UserSchema = named(
  'User',
  z.strictObject({
    id: IdSchema,
    email: z.email().max(254),
    displayName: z.string().min(1).max(80),
    avatarMediaId: IdSchema.nullable(),
    locale: LocaleSchema,
    status: UserStatusSchema,
    emailVerifiedAt: IsoDateTimeSchema.nullable(),
    createdAt: IsoDateTimeSchema,
  }),
);
export type User = z.infer<typeof UserSchema>;

export const AdminRoleSchema = z.enum(['owner', 'editor', 'analyst']);
export type AdminRole = z.infer<typeof AdminRoleSchema>;

export const AdminUserSchema = named(
  'AdminUser',
  z.strictObject({
    id: IdSchema,
    email: z.email().max(254),
    displayName: z.string().min(1).max(80),
    role: AdminRoleSchema,
    status: z.enum(['active', 'disabled']),
    lastLoginAt: IsoDateTimeSchema.nullable(),
    createdAt: IsoDateTimeSchema,
  }),
);
export type AdminUser = z.infer<typeof AdminUserSchema>;

export const SessionSchema = named(
  'Session',
  z.strictObject({
    id: IdSchema,
    kind: z.enum(['user', 'admin']),
    deviceLabel: z.string().max(120).nullable(),
    createdAt: IsoDateTimeSchema,
    lastUsedAt: IsoDateTimeSchema,
    expiresAt: IsoDateTimeSchema,
    current: z.boolean(),
  }),
);
export type Session = z.infer<typeof SessionSchema>;

// ── Requests ──────────────────────────────────────────────────────────────

export const RegisterRequestSchema = named(
  'RegisterRequest',
  z.strictObject({
    email: z.email().max(254),
    password: PasswordSchema,
    displayName: z.string().min(1).max(80),
    locale: LocaleSchema,
    acceptedTerms: z.literal(true),
  }),
);
export const LoginRequestSchema = named(
  'LoginRequest',
  z.strictObject({
    email: z.email().max(254),
    password: z.string().min(1).max(128),
    deviceLabel: z.string().max(120).optional(),
  }),
);
export const RefreshRequestSchema = named(
  'RefreshRequest',
  z.strictObject({ refreshToken: z.string().min(20).max(512) }),
);
export const LogoutRequestSchema = named(
  'LogoutRequest',
  z.strictObject({ refreshToken: z.string().min(20).max(512) }),
);
export const ForgotPasswordRequestSchema = named(
  'ForgotPasswordRequest',
  z.strictObject({ email: z.email().max(254) }),
);
export const ResetPasswordRequestSchema = named(
  'ResetPasswordRequest',
  z.strictObject({ token: z.string().min(20).max(512), password: PasswordSchema }),
);
export const UpdateProfileRequestSchema = named(
  'UpdateProfileRequest',
  z.strictObject({
    displayName: z.string().min(1).max(80).optional(),
    locale: LocaleSchema.optional(),
    /** Only `null` (remove the avatar) is accepted here. Upload a new one with `PUT /me/avatar`. */
    avatarMediaId: z.null().optional(),
  }),
);
export const AdminLoginRequestSchema = named(
  'AdminLoginRequest',
  z.strictObject({ email: z.email().max(254), password: z.string().min(1).max(128) }),
);

// ── Responses ─────────────────────────────────────────────────────────────

/**
 * Mobile token pair. The access token is a short-lived JWT (15 minutes) sent as `Authorization: Bearer`.
 * The refresh token is opaque, single-use and rotated on every refresh; the app keeps it in native secure storage.
 */
export const AuthTokensSchema = named(
  'AuthTokens',
  z.strictObject({
    accessToken: z.string(),
    accessTokenExpiresAt: IsoDateTimeSchema,
    refreshToken: z.string(),
    refreshTokenExpiresAt: IsoDateTimeSchema,
  }),
);
export type AuthTokens = z.infer<typeof AuthTokensSchema>;

export const AuthResponseSchema = named(
  'AuthResponse',
  z.strictObject({ user: UserSchema, tokens: AuthTokensSchema }),
);
export type AuthResponse = z.infer<typeof AuthResponseSchema>;

/** Admin sessions use an HttpOnly cookie; the body only reports who is signed in. */
export const AdminSessionResponseSchema = named(
  'AdminSessionResponse',
  z.strictObject({ admin: AdminUserSchema, session: SessionSchema }),
);
export type AdminSessionResponse = z.infer<typeof AdminSessionResponseSchema>;

/** Email verification link target: the app receives the emailed deep link and posts the token. */
export const VerifyEmailRequestSchema = named(
  'VerifyEmailRequest',
  z.strictObject({ token: z.string().min(20).max(512) }),
);

/** Any signed-in administrator changes their own password. Other sessions of that administrator are revoked. */
export const ChangePasswordRequestSchema = named(
  'ChangePasswordRequest',
  z
    .strictObject({
      currentPassword: z.string().min(1).max(128),
      newPassword: PasswordSchema,
    })
    .refine((v) => v.currentPassword !== v.newPassword, {
      path: ['newPassword'],
      error: 'The new password must differ from the current one',
    }),
);
