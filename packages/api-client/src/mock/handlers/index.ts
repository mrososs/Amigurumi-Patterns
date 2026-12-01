import type { MockHandlers } from '../types.ts';
import { adminAuthHandlers } from './admin-auth.ts';
import { adminMediaHandlers } from './admin-media.ts';
import { adminOpsHandlers } from './admin-ops.ts';
import { adminPatternHandlers } from './admin-patterns.ts';
import { adminPeopleHandlers } from './admin-people.ts';
import { adminSettingsHandlers } from './admin-settings.ts';
import { adminTaxonomyHandlers } from './admin-taxonomy.ts';
import { annotationHandlers } from './annotations.ts';
import { authHandlers } from './auth.ts';
import { catalogueHandlers } from './catalogue.ts';
import { engagementHandlers } from './engagement.ts';
import { libraryHandlers } from './library.ts';
import { notebookHandlers } from './notebook.ts';
import { profileHandlers } from './profile.ts';
import { rawHandlers } from './raw.ts';

/**
 * The complete handler table. Typed as `MockHandlers`, a mapped type over every `OperationId`:
 * a route added to `@amigurumi/contracts` without a handler here fails the build.
 */
export function createHandlers(): MockHandlers {
  return {
    ...catalogueHandlers,
    ...authHandlers,
    ...profileHandlers,
    ...libraryHandlers,
    ...annotationHandlers,
    ...engagementHandlers,
    ...notebookHandlers,
    ...adminAuthHandlers,
    ...adminPatternHandlers,
    ...adminTaxonomyHandlers,
    ...adminMediaHandlers,
    ...adminPeopleHandlers,
    ...adminOpsHandlers,
    ...adminSettingsHandlers,
    ...rawHandlers,
  };
}
