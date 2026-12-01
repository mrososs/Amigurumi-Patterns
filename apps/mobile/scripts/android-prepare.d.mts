export const PLUGIN_CLASS: string;
export const PLUGIN_CLASSES: string[];
export const DEFAULT_APP_ID: string;
export const SECURE_SESSION_PREFS: string;
export function readAppId(configSource: string): string | null;
export function renderPlugin(source: string, appId: string): string;
export function renderJavaMainActivity(appId: string, classes?: string[]): string;
export function patchMainActivity(source: string, kind: 'java' | 'kt', classes?: string[]): string;
export function patchManifest(source: string): string;
export function backupRuleWarnings(manifestSource: string): string[];
export function prepare(
  mobileDir: string,
  log?: (line: string) => void,
): { appId: string; changed: string[]; warnings: string[] };
