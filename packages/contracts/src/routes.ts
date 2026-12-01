import { z } from 'zod';
import { ArticleDocumentSchema } from './article.ts';
import { ChangePasswordRequestSchema, VerifyEmailRequestSchema } from './auth.ts';
import {
  AppSettingsSchema,
  SetFeaturedPatternsRequestSchema,
  UpdateSettingsRequestSchema,
} from './settings.ts';
import { ApiErrorSchema, IdSchema, OkSchema, PageQuerySchema, named } from './common.ts';
import {
  AdminLoginRequestSchema,
  AdminSessionResponseSchema,
  AdminUserSchema,
  AuthResponseSchema,
  AuthTokensSchema,
  ForgotPasswordRequestSchema,
  LoginRequestSchema,
  LogoutRequestSchema,
  RefreshRequestSchema,
  RegisterRequestSchema,
  ResetPasswordRequestSchema,
  SessionSchema,
  UpdateProfileRequestSchema,
  UserSchema,
  type AdminRole,
} from './auth.ts';
import {
  InviteAdminRequestSchema,
  ManagedUserListQuerySchema,
  ManagedUserPageSchema,
  ManagedUserSchema,
  UpdateAdminRequestSchema,
  UpdateUserStatusRequestSchema,
} from './admin-users.ts';
import { CategoryInputSchema, CategorySchema, TagInputSchema, TagSchema } from './taxonomy.ts';
import {
  CompleteMediaUploadRequestSchema,
  CreateMediaUploadRequestSchema,
  MediaAssetSchema,
  MediaListQuerySchema,
  MediaListSchema,
  MediaUploadTargetSchema,
  UpdateMediaRequestSchema,
} from './media.ts';
import {
  AdminPatternListQuerySchema,
  AdminPatternPageSchema,
  AdminPatternSchema,
  CreatePatternRequestSchema,
  PatternDetailSchema,
  PatternListQuerySchema,
  PatternPageSchema,
  PatternSearchQuerySchema,
  PublishPatternRequestSchema,
  UpdatePatternRequestSchema,
  ValidateArticleRequestSchema,
} from './pattern.ts';
import {
  AnnotationsQuerySchema,
  FavoriteSchema,
  HighlightListSchema,
  HighlightSchema,
  LibraryFavoritePageSchema,
  LibraryProgressPageSchema,
  ReadingPreferencesSchema,
  ReadingProgressSchema,
  ReminderInputSchema,
  ReminderListSchema,
  ReminderSchema,
  StickyNoteListSchema,
  StickyNoteSchema,
  UpdateReadingPreferencesRequestSchema,
  UpdateReadingProgressRequestSchema,
  UpsertHighlightRequestSchema,
  UpsertStickyNoteRequestSchema,
} from './library.ts';
import {
  AdConfigSchema,
  AdPlacementInputSchema,
  AdPlacementSchema,
  AnalyticsBatchRequestSchema,
  AnalyticsOverviewSchema,
  AnalyticsRangeSchema,
  BroadcastInputSchema,
  BroadcastPageSchema,
  BroadcastSchema,
  NotificationPageSchema,
  NotificationPreferencesSchema,
  RegisterDeviceRequestSchema,
  UnreadCountSchema,
} from './engagement.ts';

export type HttpMethod = 'get' | 'post' | 'put' | 'patch' | 'delete';

/** Who may call a route. `admin` routes list the admin roles that may. */
export type RouteAuth =
  { kind: 'public' } | { kind: 'user' } | { kind: 'admin'; roles: readonly AdminRole[] };

/**
 * A non-JSON request or response body (image bytes). Such operations are documented here and in openapi.yaml, but the
 * Worker mounts them by hand instead of through the JSON router (no Zod body, response checked by tests).
 */
export interface RawBodySpec {
  contentTypes: readonly string[];
  description: string;
}

export interface RouteDef {
  operationId: string;
  method: HttpMethod;
  /** OpenAPI path template, relative to `/api/v1`. */
  path: string;
  tag: string;
  summary: string;
  auth: RouteAuth;
  params?: z.ZodObject;
  query?: z.ZodObject;
  /** Must be a schema registered with `named()`. */
  body?: z.ZodType;
  /** Set for operations whose request and/or response is raw bytes. */
  raw?: { request?: RawBodySpec; response?: RawBodySpec };
  /** Status code → named schema, or `null` for an empty body. */
  responses: Record<number, z.ZodType | null>;
}

const pub: RouteAuth = { kind: 'public' };
const user: RouteAuth = { kind: 'user' };
const anyAdmin: RouteAuth = { kind: 'admin', roles: ['owner', 'editor', 'analyst'] };
const editors: RouteAuth = { kind: 'admin', roles: ['owner', 'editor'] };
const owners: RouteAuth = { kind: 'admin', roles: ['owner'] };
const analysts: RouteAuth = { kind: 'admin', roles: ['owner', 'analyst'] };

const idParam = z.strictObject({ id: IdSchema });
const patternIdParam = z.strictObject({ patternId: IdSchema });
/** Generic so the item type survives into the route table (consumers get real item types, not unknown). */
const ListResult = <T extends z.ZodType>(id: string, schema: T) =>
  named(id, z.strictObject({ items: z.array(schema) }));
const AdminList = ListResult('AdminUserList', AdminUserSchema);
const SessionList = ListResult('SessionList', SessionSchema);
const CategoryList = ListResult('CategoryList', CategorySchema);
const TagList = ListResult('TagList', TagSchema);
const AdPlacementList = ListResult('AdPlacementList', AdPlacementSchema);

export type SessionList = z.infer<typeof SessionList>;
export type AdminUserList = z.infer<typeof AdminList>;
export type CategoryList = z.infer<typeof CategoryList>;
export type TagList = z.infer<typeof TagList>;
export type AdPlacementList = z.infer<typeof AdPlacementList>;
const ValidationResult = named(
  'ValidateArticleResponse',
  z.strictObject({
    valid: z.boolean(),
    errors: z.array(z.strictObject({ path: z.string(), message: z.string() })),
    /** The normalised, re-validated document when `valid` is true. */
    article: ArticleDocumentSchema.nullable(),
  }),
);
const HomeFeedSchema = named(
  'HomeFeed',
  z.strictObject({
    featured: PatternPageSchema.shape.items,
    newest: PatternPageSchema.shape.items,
    popular: PatternPageSchema.shape.items,
    categories: z.array(CategorySchema),
  }),
);
const ConfigSchema = named(
  'AppConfig',
  z.strictObject({
    minSupportedAppVersion: z.string(),
    apiVersion: z.literal(1),
    features: z.strictObject({ ads: z.boolean(), voiceReader: z.boolean() }),
  }),
);

/**
 * The single source of truth for routes. `docs/integration/openapi.yaml` is generated from this table
 * (`pnpm contracts:generate`); the mock adapter, the API client and the Worker all type against it.
 */
export const routes = [
  // ── Public / config ────────────────────────────────────────────────────
  {
    operationId: 'getConfig',
    method: 'get',
    path: '/config',
    tag: 'Config',
    summary: 'Client configuration and feature flags',
    auth: pub,
    responses: { 200: ConfigSchema },
  },
  {
    operationId: 'getAdConfig',
    method: 'get',
    path: '/config/ads',
    tag: 'Advertising',
    summary: 'Enabled ad placements for the mobile app',
    auth: pub,
    responses: { 200: AdConfigSchema },
  },

  // ── Mobile auth ────────────────────────────────────────────────────────
  {
    operationId: 'register',
    method: 'post',
    path: '/auth/register',
    tag: 'Auth',
    summary: 'Create a reader account',
    auth: pub,
    body: RegisterRequestSchema,
    responses: { 201: AuthResponseSchema, 409: ApiErrorSchema },
  },
  {
    operationId: 'login',
    method: 'post',
    path: '/auth/login',
    tag: 'Auth',
    summary: 'Sign in a reader',
    auth: pub,
    body: LoginRequestSchema,
    responses: { 200: AuthResponseSchema, 401: ApiErrorSchema },
  },
  {
    operationId: 'refresh',
    method: 'post',
    path: '/auth/refresh',
    tag: 'Auth',
    summary: 'Rotate the refresh token and obtain a new access token',
    auth: pub,
    body: RefreshRequestSchema,
    responses: { 200: AuthTokensSchema, 401: ApiErrorSchema, 409: ApiErrorSchema },
  },
  {
    operationId: 'logout',
    method: 'post',
    path: '/auth/logout',
    tag: 'Auth',
    summary: 'Revoke the current session',
    auth: user,
    body: LogoutRequestSchema,
    responses: { 200: OkSchema },
  },
  {
    operationId: 'forgotPassword',
    method: 'post',
    path: '/auth/forgot-password',
    tag: 'Auth',
    summary: 'Request a reset link. Always answers 200 to avoid account enumeration',
    auth: pub,
    body: ForgotPasswordRequestSchema,
    responses: { 200: OkSchema },
  },
  {
    operationId: 'resetPassword',
    method: 'post',
    path: '/auth/reset-password',
    tag: 'Auth',
    summary: 'Set a new password with a reset token',
    auth: pub,
    body: ResetPasswordRequestSchema,
    responses: { 200: OkSchema, 400: ApiErrorSchema },
  },

  // ── Reader profile ─────────────────────────────────────────────────────
  {
    operationId: 'getMe',
    method: 'get',
    path: '/me',
    tag: 'Profile',
    summary: 'Current reader',
    auth: user,
    responses: { 200: UserSchema },
  },
  {
    operationId: 'updateMe',
    method: 'patch',
    path: '/me',
    tag: 'Profile',
    summary: 'Update profile',
    auth: user,
    body: UpdateProfileRequestSchema,
    responses: { 200: UserSchema },
  },
  {
    operationId: 'deleteMe',
    method: 'delete',
    path: '/me',
    tag: 'Profile',
    summary: 'Delete the account and every private record',
    auth: user,
    responses: { 200: OkSchema },
  },
  {
    operationId: 'listMySessions',
    method: 'get',
    path: '/me/sessions',
    tag: 'Profile',
    summary: 'Signed-in devices',
    auth: user,
    responses: { 200: SessionList },
  },
  {
    operationId: 'revokeMySession',
    method: 'delete',
    path: '/me/sessions/{id}',
    tag: 'Profile',
    summary: 'Sign a device out',
    auth: user,
    params: idParam,
    responses: { 200: OkSchema },
  },

  // ── Catalogue (public, cacheable) ──────────────────────────────────────
  {
    operationId: 'getHomeFeed',
    method: 'get',
    path: '/home',
    tag: 'Catalogue',
    summary: 'Home screen feed',
    auth: pub,
    query: z.strictObject({ locale: z.enum(['ar', 'en']).optional() }),
    responses: { 200: HomeFeedSchema },
  },
  {
    operationId: 'listPatterns',
    method: 'get',
    path: '/patterns',
    tag: 'Catalogue',
    summary: 'Published patterns',
    auth: pub,
    query: PatternListQuerySchema,
    responses: { 200: PatternPageSchema },
  },
  {
    operationId: 'searchPatterns',
    method: 'get',
    path: '/patterns/search',
    tag: 'Catalogue',
    summary: 'Search published patterns',
    auth: pub,
    query: PatternSearchQuerySchema,
    responses: { 200: PatternPageSchema },
  },
  {
    operationId: 'getPattern',
    method: 'get',
    path: '/patterns/{id}',
    tag: 'Catalogue',
    summary: 'Full pattern with article',
    auth: pub,
    params: idParam,
    responses: { 200: PatternDetailSchema, 404: ApiErrorSchema },
  },
  {
    operationId: 'listCategories',
    method: 'get',
    path: '/categories',
    tag: 'Catalogue',
    summary: 'Categories',
    auth: pub,
    responses: { 200: CategoryList },
  },
  {
    operationId: 'listTags',
    method: 'get',
    path: '/tags',
    tag: 'Catalogue',
    summary: 'Tags',
    auth: pub,
    responses: { 200: TagList },
  },

  // ── Reader library (private) ───────────────────────────────────────────
  {
    operationId: 'listFavorites',
    method: 'get',
    path: '/me/favorites',
    tag: 'Library',
    summary: 'Saved patterns',
    auth: user,
    query: PageQuerySchema,
    responses: { 200: LibraryFavoritePageSchema },
  },
  {
    operationId: 'addFavorite',
    method: 'put',
    path: '/me/favorites/{patternId}',
    tag: 'Library',
    summary: 'Save a pattern (idempotent)',
    auth: user,
    params: patternIdParam,
    responses: { 200: FavoriteSchema },
  },
  {
    operationId: 'removeFavorite',
    method: 'delete',
    path: '/me/favorites/{patternId}',
    tag: 'Library',
    summary: 'Remove a saved pattern',
    auth: user,
    params: patternIdParam,
    responses: { 200: OkSchema },
  },
  {
    operationId: 'listProgress',
    method: 'get',
    path: '/me/progress',
    tag: 'Library',
    summary: 'Patterns in progress or completed',
    auth: user,
    query: PageQuerySchema.extend({ state: z.enum(['in-progress', 'completed']).optional() }),
    responses: { 200: LibraryProgressPageSchema },
  },
  {
    operationId: 'getProgress',
    method: 'get',
    path: '/me/progress/{patternId}',
    tag: 'Library',
    summary: 'Reading position for one pattern',
    auth: user,
    params: patternIdParam,
    responses: { 200: ReadingProgressSchema, 404: ApiErrorSchema },
  },
  {
    operationId: 'putProgress',
    method: 'put',
    path: '/me/progress/{patternId}',
    tag: 'Library',
    summary: 'Save reading position and completion',
    auth: user,
    params: patternIdParam,
    body: UpdateReadingProgressRequestSchema,
    responses: { 200: ReadingProgressSchema },
  },
  {
    operationId: 'getReadingPreferences',
    method: 'get',
    path: '/me/reading-preferences',
    tag: 'Library',
    summary: 'Reading appearance',
    auth: user,
    responses: { 200: ReadingPreferencesSchema },
  },
  {
    operationId: 'updateReadingPreferences',
    method: 'patch',
    path: '/me/reading-preferences',
    tag: 'Library',
    summary: 'Update reading appearance',
    auth: user,
    body: UpdateReadingPreferencesRequestSchema,
    responses: { 200: ReadingPreferencesSchema },
  },
  {
    operationId: 'listHighlights',
    method: 'get',
    path: '/me/highlights',
    tag: 'Annotations',
    summary: 'Own highlights',
    auth: user,
    query: AnnotationsQuerySchema,
    responses: { 200: HighlightListSchema },
  },
  {
    operationId: 'putHighlight',
    method: 'put',
    path: '/me/highlights/{id}',
    tag: 'Annotations',
    summary: 'Create or replace a highlight (client-generated id)',
    auth: user,
    params: idParam,
    body: UpsertHighlightRequestSchema,
    responses: { 200: HighlightSchema },
  },
  {
    operationId: 'deleteHighlight',
    method: 'delete',
    path: '/me/highlights/{id}',
    tag: 'Annotations',
    summary: 'Delete a highlight',
    auth: user,
    params: idParam,
    responses: { 200: OkSchema },
  },
  {
    operationId: 'listStickyNotes',
    method: 'get',
    path: '/me/notes',
    tag: 'Annotations',
    summary: 'Own sticky notes',
    auth: user,
    query: AnnotationsQuerySchema,
    responses: { 200: StickyNoteListSchema },
  },
  {
    operationId: 'putStickyNote',
    method: 'put',
    path: '/me/notes/{id}',
    tag: 'Annotations',
    summary: 'Create or replace a sticky note (client-generated id)',
    auth: user,
    params: idParam,
    body: UpsertStickyNoteRequestSchema,
    responses: { 200: StickyNoteSchema },
  },
  {
    operationId: 'deleteStickyNote',
    method: 'delete',
    path: '/me/notes/{id}',
    tag: 'Annotations',
    summary: 'Delete a sticky note',
    auth: user,
    params: idParam,
    responses: { 200: OkSchema },
  },
  {
    operationId: 'listReminders',
    method: 'get',
    path: '/me/reminders',
    tag: 'Reminders',
    summary: 'Own reminders',
    auth: user,
    responses: { 200: ReminderListSchema },
  },
  {
    operationId: 'createReminder',
    method: 'post',
    path: '/me/reminders',
    tag: 'Reminders',
    summary: 'Create a reminder',
    auth: user,
    body: ReminderInputSchema,
    responses: { 201: ReminderSchema },
  },
  {
    operationId: 'updateReminder',
    method: 'put',
    path: '/me/reminders/{id}',
    tag: 'Reminders',
    summary: 'Replace a reminder',
    auth: user,
    params: idParam,
    body: ReminderInputSchema,
    responses: { 200: ReminderSchema },
  },
  {
    operationId: 'deleteReminder',
    method: 'delete',
    path: '/me/reminders/{id}',
    tag: 'Reminders',
    summary: 'Delete a reminder',
    auth: user,
    params: idParam,
    responses: { 200: OkSchema },
  },

  // ── Notifications & analytics ingest ───────────────────────────────────
  {
    operationId: 'listNotifications',
    method: 'get',
    path: '/me/notifications',
    tag: 'Notifications',
    summary: 'In-app notifications',
    auth: user,
    query: PageQuerySchema,
    responses: { 200: NotificationPageSchema },
  },
  {
    operationId: 'getUnreadCount',
    method: 'get',
    path: '/me/notifications/unread-count',
    tag: 'Notifications',
    summary: 'Unread badge count',
    auth: user,
    responses: { 200: UnreadCountSchema },
  },
  {
    operationId: 'markNotificationRead',
    method: 'post',
    path: '/me/notifications/{id}/read',
    tag: 'Notifications',
    summary: 'Mark one notification read',
    auth: user,
    params: idParam,
    responses: { 200: OkSchema },
  },
  {
    operationId: 'markAllNotificationsRead',
    method: 'post',
    path: '/me/notifications/read-all',
    tag: 'Notifications',
    summary: 'Mark every notification read',
    auth: user,
    responses: { 200: OkSchema },
  },
  {
    operationId: 'getNotificationPreferences',
    method: 'get',
    path: '/me/notification-preferences',
    tag: 'Notifications',
    summary: 'Notification toggles',
    auth: user,
    responses: { 200: NotificationPreferencesSchema },
  },
  {
    operationId: 'updateNotificationPreferences',
    method: 'put',
    path: '/me/notification-preferences',
    tag: 'Notifications',
    summary: 'Update notification toggles',
    auth: user,
    body: NotificationPreferencesSchema,
    responses: { 200: NotificationPreferencesSchema },
  },
  {
    operationId: 'registerDevice',
    method: 'put',
    path: '/me/devices',
    tag: 'Notifications',
    summary: 'Register or refresh the push token',
    auth: user,
    body: RegisterDeviceRequestSchema,
    responses: { 200: OkSchema },
  },
  {
    operationId: 'ingestAnalytics',
    method: 'post',
    path: '/analytics/events',
    tag: 'Analytics',
    summary: 'Batch ingest of anonymous usage events',
    auth: pub,
    body: AnalyticsBatchRequestSchema,
    responses: { 202: OkSchema },
  },

  // ── Admin auth ─────────────────────────────────────────────────────────
  {
    operationId: 'adminLogin',
    method: 'post',
    path: '/admin/auth/login',
    tag: 'Admin auth',
    summary: 'Sign in an administrator (sets the session cookie)',
    auth: pub,
    body: AdminLoginRequestSchema,
    responses: { 200: AdminSessionResponseSchema, 401: ApiErrorSchema },
  },
  {
    operationId: 'adminLogout',
    method: 'post',
    path: '/admin/auth/logout',
    tag: 'Admin auth',
    summary: 'Sign out (clears the cookie)',
    auth: anyAdmin,
    responses: { 200: OkSchema },
  },
  {
    operationId: 'adminMe',
    method: 'get',
    path: '/admin/auth/me',
    tag: 'Admin auth',
    summary: 'Current administrator and session',
    auth: anyAdmin,
    responses: { 200: AdminSessionResponseSchema },
  },

  // ── Admin: patterns ────────────────────────────────────────────────────
  {
    operationId: 'adminListPatterns',
    method: 'get',
    path: '/admin/patterns',
    tag: 'Admin patterns',
    summary: 'All patterns including drafts',
    auth: anyAdmin,
    query: AdminPatternListQuerySchema,
    responses: { 200: AdminPatternPageSchema },
  },
  {
    operationId: 'adminCreatePattern',
    method: 'post',
    path: '/admin/patterns',
    tag: 'Admin patterns',
    summary: 'Create a draft pattern',
    auth: editors,
    body: CreatePatternRequestSchema,
    responses: { 201: AdminPatternSchema, 400: ApiErrorSchema, 422: ApiErrorSchema },
  },
  {
    operationId: 'adminGetPattern',
    method: 'get',
    path: '/admin/patterns/{id}',
    tag: 'Admin patterns',
    summary: 'One pattern for editing',
    auth: anyAdmin,
    params: idParam,
    responses: { 200: AdminPatternSchema, 404: ApiErrorSchema },
  },
  {
    operationId: 'adminUpdatePattern',
    method: 'patch',
    path: '/admin/patterns/{id}',
    tag: 'Admin patterns',
    summary: 'Update with optimistic concurrency',
    auth: editors,
    params: idParam,
    body: UpdatePatternRequestSchema,
    responses: { 200: AdminPatternSchema, 409: ApiErrorSchema, 422: ApiErrorSchema },
  },
  {
    operationId: 'adminPublishPattern',
    method: 'post',
    path: '/admin/patterns/{id}/publish',
    tag: 'Admin patterns',
    summary: 'Publish or schedule',
    auth: editors,
    params: idParam,
    body: PublishPatternRequestSchema,
    responses: { 200: AdminPatternSchema, 409: ApiErrorSchema, 422: ApiErrorSchema },
  },
  {
    operationId: 'adminUnpublishPattern',
    method: 'post',
    path: '/admin/patterns/{id}/unpublish',
    tag: 'Admin patterns',
    summary: 'Return to draft',
    auth: editors,
    params: idParam,
    responses: { 200: AdminPatternSchema },
  },
  {
    operationId: 'adminDeletePattern',
    method: 'delete',
    path: '/admin/patterns/{id}',
    tag: 'Admin patterns',
    summary: 'Delete a pattern (owners only)',
    auth: owners,
    params: idParam,
    responses: { 200: OkSchema },
  },
  {
    operationId: 'adminValidateArticle',
    method: 'post',
    path: '/admin/articles/validate',
    tag: 'Admin patterns',
    summary: 'Validate and normalise an article document without saving',
    auth: editors,
    body: ValidateArticleRequestSchema,
    responses: { 200: ValidationResult },
  },

  // ── Admin: taxonomy ────────────────────────────────────────────────────
  {
    operationId: 'adminCreateCategory',
    method: 'post',
    path: '/admin/categories',
    tag: 'Admin taxonomy',
    summary: 'Create a category',
    auth: editors,
    body: CategoryInputSchema,
    responses: { 201: CategorySchema },
  },
  {
    operationId: 'adminUpdateCategory',
    method: 'put',
    path: '/admin/categories/{id}',
    tag: 'Admin taxonomy',
    summary: 'Replace a category',
    auth: editors,
    params: idParam,
    body: CategoryInputSchema,
    responses: { 200: CategorySchema },
  },
  {
    operationId: 'adminDeleteCategory',
    method: 'delete',
    path: '/admin/categories/{id}',
    tag: 'Admin taxonomy',
    summary: 'Delete an empty category',
    auth: editors,
    params: idParam,
    responses: { 200: OkSchema, 409: ApiErrorSchema },
  },
  {
    operationId: 'adminCreateTag',
    method: 'post',
    path: '/admin/tags',
    tag: 'Admin taxonomy',
    summary: 'Create a tag',
    auth: editors,
    body: TagInputSchema,
    responses: { 201: TagSchema },
  },
  {
    operationId: 'adminUpdateTag',
    method: 'put',
    path: '/admin/tags/{id}',
    tag: 'Admin taxonomy',
    summary: 'Replace a tag',
    auth: editors,
    params: idParam,
    body: TagInputSchema,
    responses: { 200: TagSchema },
  },
  {
    operationId: 'adminDeleteTag',
    method: 'delete',
    path: '/admin/tags/{id}',
    tag: 'Admin taxonomy',
    summary: 'Delete a tag',
    auth: editors,
    params: idParam,
    responses: { 200: OkSchema },
  },

  // ── Admin: media ───────────────────────────────────────────────────────
  {
    operationId: 'adminListMedia',
    method: 'get',
    path: '/admin/media',
    tag: 'Admin media',
    summary: 'Media library',
    auth: anyAdmin,
    query: MediaListQuerySchema,
    responses: { 200: MediaListSchema },
  },
  {
    operationId: 'adminGetMedia',
    method: 'get',
    path: '/admin/media/{id}',
    tag: 'Admin media',
    summary:
      'One finished media asset by id, for the editor licence check and the media library (unfinished uploads are 404)',
    auth: anyAdmin,
    params: idParam,
    responses: { 200: MediaAssetSchema, 404: ApiErrorSchema },
  },
  {
    operationId: 'adminCreateMediaUpload',
    method: 'post',
    path: '/admin/media/uploads',
    tag: 'Admin media',
    summary: 'Step 1: obtain a one-time upload target',
    auth: editors,
    body: CreateMediaUploadRequestSchema,
    responses: { 201: MediaUploadTargetSchema, 413: ApiErrorSchema, 415: ApiErrorSchema },
  },
  {
    operationId: 'adminCompleteMediaUpload',
    method: 'post',
    path: '/admin/media/{id}/complete',
    tag: 'Admin media',
    summary: 'Step 3: verify the upload and store metadata',
    auth: editors,
    params: idParam,
    body: CompleteMediaUploadRequestSchema,
    responses: { 200: MediaAssetSchema, 422: ApiErrorSchema },
  },
  {
    operationId: 'adminUpdateMedia',
    method: 'patch',
    path: '/admin/media/{id}',
    tag: 'Admin media',
    summary: 'Edit alt text and licence status',
    auth: editors,
    params: idParam,
    body: UpdateMediaRequestSchema,
    responses: { 200: MediaAssetSchema },
  },
  {
    operationId: 'adminDeleteMedia',
    method: 'delete',
    path: '/admin/media/{id}',
    tag: 'Admin media',
    summary: 'Delete an unused asset',
    auth: editors,
    params: idParam,
    responses: { 200: OkSchema, 409: ApiErrorSchema },
  },

  // ── Admin: people ──────────────────────────────────────────────────────
  {
    operationId: 'adminListUsers',
    method: 'get',
    path: '/admin/users',
    tag: 'Admin users',
    summary: 'Readers (account facts only, never private content)',
    auth: anyAdmin,
    query: ManagedUserListQuerySchema,
    responses: { 200: ManagedUserPageSchema },
  },
  {
    operationId: 'adminUpdateUserStatus',
    method: 'patch',
    path: '/admin/users/{id}/status',
    tag: 'Admin users',
    summary: 'Suspend or reactivate a reader',
    auth: owners,
    params: idParam,
    body: UpdateUserStatusRequestSchema,
    responses: { 200: ManagedUserSchema },
  },
  {
    operationId: 'adminListAdmins',
    method: 'get',
    path: '/admin/admins',
    tag: 'Admin users',
    summary: 'Administrators',
    auth: owners,
    responses: { 200: AdminList },
  },
  {
    operationId: 'adminInviteAdmin',
    method: 'post',
    path: '/admin/admins',
    tag: 'Admin users',
    summary: 'Invite an administrator',
    auth: owners,
    body: InviteAdminRequestSchema,
    responses: { 201: AdminUserSchema },
  },
  {
    operationId: 'adminUpdateAdmin',
    method: 'patch',
    path: '/admin/admins/{id}',
    tag: 'Admin users',
    summary: 'Change role or disable',
    auth: owners,
    params: idParam,
    body: UpdateAdminRequestSchema,
    responses: { 200: AdminUserSchema },
  },

  // ── Admin: notifications, analytics, advertising ───────────────────────
  {
    operationId: 'adminListBroadcasts',
    method: 'get',
    path: '/admin/broadcasts',
    tag: 'Admin notifications',
    summary: 'Broadcast history',
    auth: anyAdmin,
    query: PageQuerySchema,
    responses: { 200: BroadcastPageSchema },
  },
  {
    operationId: 'adminCreateBroadcast',
    method: 'post',
    path: '/admin/broadcasts',
    tag: 'Admin notifications',
    summary: 'Create a broadcast (draft or scheduled)',
    auth: editors,
    body: BroadcastInputSchema,
    responses: { 201: BroadcastSchema },
  },
  {
    operationId: 'adminSendBroadcast',
    method: 'post',
    path: '/admin/broadcasts/{id}/send',
    tag: 'Admin notifications',
    summary: 'Send now',
    auth: editors,
    params: idParam,
    responses: { 200: BroadcastSchema },
  },
  {
    operationId: 'adminCancelBroadcast',
    method: 'post',
    path: '/admin/broadcasts/{id}/cancel',
    tag: 'Admin notifications',
    summary: 'Cancel a scheduled broadcast',
    auth: editors,
    params: idParam,
    responses: { 200: BroadcastSchema },
  },
  {
    operationId: 'adminAnalyticsOverview',
    method: 'get',
    path: '/admin/analytics/overview',
    tag: 'Admin analytics',
    summary: 'Aggregated usage',
    auth: analysts,
    query: z.strictObject({ range: AnalyticsRangeSchema.default('30d') }),
    responses: { 200: AnalyticsOverviewSchema },
  },
  {
    operationId: 'adminListAdPlacements',
    method: 'get',
    path: '/admin/ads/placements',
    tag: 'Admin advertising',
    summary: 'Ad placements',
    auth: anyAdmin,
    responses: { 200: AdPlacementList },
  },
  {
    operationId: 'adminCreateAdPlacement',
    method: 'post',
    path: '/admin/ads/placements',
    tag: 'Admin advertising',
    summary: 'Create a placement',
    auth: owners,
    body: AdPlacementInputSchema,
    responses: { 201: AdPlacementSchema },
  },
  {
    operationId: 'adminUpdateAdPlacement',
    method: 'put',
    path: '/admin/ads/placements/{id}',
    tag: 'Admin advertising',
    summary: 'Replace a placement',
    auth: owners,
    params: idParam,
    body: AdPlacementInputSchema,
    responses: { 200: AdPlacementSchema },
  },

  // ── Contract update 2 (backend proposals) ──────────────────────────────
  {
    operationId: 'verifyEmail',
    method: 'post',
    path: '/auth/verify-email',
    tag: 'Auth',
    summary: 'Verify an email address with the token from the emailed link',
    auth: pub,
    body: VerifyEmailRequestSchema,
    responses: { 200: OkSchema, 400: ApiErrorSchema },
  },
  {
    operationId: 'resendVerification',
    method: 'post',
    path: '/me/email-verification',
    tag: 'Profile',
    summary: 'Send a new verification email (rate limited; a no-op when already verified)',
    auth: user,
    responses: { 200: OkSchema },
  },
  {
    operationId: 'uploadMyAvatar',
    method: 'put',
    path: '/me/avatar',
    tag: 'Profile',
    summary:
      'Upload or replace the reader avatar (JPEG, PNG or WebP, up to 2 MB). Metadata is stripped',
    auth: user,
    raw: {
      request: {
        contentTypes: ['image/jpeg', 'image/png', 'image/webp'],
        description: 'The image bytes',
      },
    },
    responses: { 200: UserSchema, 413: ApiErrorSchema, 415: ApiErrorSchema, 422: ApiErrorSchema },
  },
  {
    operationId: 'getMyAvatar',
    method: 'get',
    path: '/me/avatar',
    tag: 'Profile',
    summary: 'The reader’s own avatar bytes. Private: never served to anyone else',
    auth: user,
    raw: {
      response: {
        contentTypes: ['image/jpeg', 'image/png', 'image/webp'],
        description: 'The image bytes',
      },
    },
    responses: { 200: null, 404: ApiErrorSchema },
  },
  {
    operationId: 'deleteMyAvatar',
    method: 'delete',
    path: '/me/avatar',
    tag: 'Profile',
    summary: 'Remove the avatar',
    auth: user,
    responses: { 200: UserSchema },
  },
  {
    operationId: 'getMedia',
    method: 'get',
    path: '/media/{id}',
    tag: 'Media',
    summary:
      'Image bytes. Public only while the asset is used by a published pattern or a category cover; supports ETag / If-None-Match (304). Administrators can also read unpublished assets',
    auth: pub,
    params: idParam,
    raw: {
      response: {
        contentTypes: ['image/jpeg', 'image/png', 'image/webp'],
        description: 'The image bytes',
      },
    },
    responses: { 200: null, 304: null, 404: ApiErrorSchema },
  },
  {
    operationId: 'adminUploadMediaContent',
    method: 'put',
    path: '/admin/media/uploads/{id}/content',
    tag: 'Admin media',
    summary:
      'Send the image bytes to the one-time target returned by adminCreateMediaUpload. Authorised by the signed query, not by a cookie. Metadata (EXIF/GPS) is stripped before storage',
    auth: pub,
    params: idParam,
    query: z.strictObject({
      expires: z.coerce.number().int(),
      signature: z.string().regex(/^[0-9a-f]{64}$/),
    }),
    raw: {
      request: {
        contentTypes: ['image/jpeg', 'image/png', 'image/webp'],
        description: 'The image bytes',
      },
    },
    responses: {
      200: OkSchema,
      400: ApiErrorSchema,
      403: ApiErrorSchema,
      413: ApiErrorSchema,
      415: ApiErrorSchema,
    },
  },
  {
    operationId: 'adminChangePassword',
    method: 'post',
    path: '/admin/auth/change-password',
    tag: 'Admin auth',
    summary: 'Change the signed-in administrator’s own password (other sessions are revoked)',
    auth: anyAdmin,
    body: ChangePasswordRequestSchema,
    responses: { 200: OkSchema, 400: ApiErrorSchema },
  },
  {
    operationId: 'adminArchivePattern',
    method: 'post',
    path: '/admin/patterns/{id}/archive',
    tag: 'Admin patterns',
    summary: 'Archive: hidden from readers like a draft, kept with its history and readers’ notes',
    auth: editors,
    params: idParam,
    responses: { 200: AdminPatternSchema },
  },
  {
    operationId: 'adminGetSettings',
    method: 'get',
    path: '/admin/settings',
    tag: 'Admin settings',
    summary: 'Application settings',
    auth: anyAdmin,
    responses: { 200: AppSettingsSchema },
  },
  {
    operationId: 'adminUpdateSettings',
    method: 'patch',
    path: '/admin/settings',
    tag: 'Admin settings',
    summary: 'Update application settings (owners only)',
    auth: owners,
    body: UpdateSettingsRequestSchema,
    responses: { 200: AppSettingsSchema },
  },
  {
    operationId: 'adminSetFeaturedPatterns',
    method: 'put',
    path: '/admin/featured-patterns',
    tag: 'Admin settings',
    summary:
      'Replace the featured patterns shown on Home (published patterns only, at most 10, order kept)',
    auth: editors,
    body: SetFeaturedPatternsRequestSchema,
    responses: { 200: AppSettingsSchema, 400: ApiErrorSchema },
  },
] as const satisfies readonly RouteDef[];

/** Operations whose bodies are raw bytes; the Worker mounts these by hand. */
export type RawOperationId = Extract<Routes[number], { raw: unknown }>['operationId'];
/** Operations served by the JSON router. */
export type JsonOperationId = Exclude<OperationId, RawOperationId>;
export const RAW_OPERATION_IDS: readonly string[] = (routes as readonly RouteDef[])
  .filter((r) => r.raw !== undefined)
  .map((r) => r.operationId);

export type Routes = typeof routes;
export type OperationId = Routes[number]['operationId'];
