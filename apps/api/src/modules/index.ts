import type { HandlerMap } from '../routes/define.ts';
import { adminAuthHandlers } from './admin-auth.ts';
import { adminMediaHandlers } from './admin-media.ts';
import { adminPatternHandlers } from './admin-patterns.ts';
import { adminPeopleHandlers } from './admin-people.ts';
import { adminSettingsHandlers } from './admin-settings.ts';
import { adminTaxonomyHandlers } from './admin-taxonomy.ts';
import { analyticsHandlers } from './analytics.ts';
import { authHandlers } from './auth.ts';
import { authExtraHandlers } from './auth-extra.ts';
import { catalogHandlers } from './catalog.ts';
import { libraryHandlers } from './library.ts';
import { notebookHandlers } from './notebook.ts';
import { notificationHandlers } from './notifications.ts';

/** One entry per feature module; every operation of the contract's route table is implemented in exactly one of them. */
export const handlers: HandlerMap = {
  ...authHandlers,
  ...authExtraHandlers,
  ...adminAuthHandlers,
  ...catalogHandlers,
  ...libraryHandlers,
  ...notebookHandlers,
  ...notificationHandlers,
  ...analyticsHandlers,
  ...adminPatternHandlers,
  ...adminTaxonomyHandlers,
  ...adminMediaHandlers,
  ...adminPeopleHandlers,
  ...adminSettingsHandlers,
};
