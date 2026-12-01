import type { LocaleCode, MessageTree } from './types.ts';
import * as adminEditor from './messages/adminEditor.ts';
import * as adminMedia from './messages/adminMedia.ts';
import * as adminMisc from './messages/adminMisc.ts';
import * as adminPatterns from './messages/adminPatterns.ts';
import * as adminShell from './messages/adminShell.ts';
import * as auth from './messages/auth.ts';
import * as common from './messages/common.ts';
import * as explore from './messages/explore.ts';
import * as home from './messages/home.ts';
import * as library from './messages/library.ts';
import * as notebook from './messages/notebook.ts';
import * as onboarding from './messages/onboarding.ts';
import * as profile from './messages/profile.ts';
import * as reader from './messages/reader.ts';

/**
 * One file per feature under ./messages. Each exports `en` and a compile-time-checked `ar`.
 * Key layout: `<feature>.<screen or group>.<name>`. The top-level key of every file is its feature name,
 * except `common`, whose keys are spread at the root (`actions.save`, `state.loading`, …).
 */
const features = {
  auth,
  onboarding,
  home,
  explore,
  reader,
  library,
  notebook,
  profile,
  adminShell,
  adminPatterns,
  adminEditor,
  adminMedia,
  adminMisc,
};

function build(locale: LocaleCode): MessageTree {
  const tree: MessageTree = { ...common[locale] };
  for (const [name, module] of Object.entries(features)) tree[name] = module[locale];
  return tree;
}

export const messages: Record<LocaleCode, MessageTree> = { en: build('en'), ar: build('ar') };

/** Flattened `a.b.c` leaf keys, used by the parity test. */
export function flattenKeys(tree: MessageTree, prefix = ''): string[] {
  return Object.entries(tree).flatMap(([key, value]) =>
    typeof value === 'string' ? [`${prefix}${key}`] : flattenKeys(value, `${prefix}${key}.`),
  );
}
