import { formatNumber, messages, type LocaleCode, type MessageTree } from '@amigurumi/localization';

/**
 * Reader chrome strings in the PREVIEW language, independent of the dashboard's interface language
 * (an English dashboard previews an Arabic pattern with Arabic chrome, as the reader will see it).
 */
export function previewText(
  locale: LocaleCode,
  key: string,
  params: Record<string, string | number> = {},
): string {
  let node: string | MessageTree | undefined = messages[locale].adminEditor;
  for (const part of `preview.${key}`.split('.')) {
    node = typeof node === 'object' ? node[part] : undefined;
  }
  const template = typeof node === 'string' ? node : key;
  return template.replace(/\{(\w+)\}/gu, (_, name: string) => {
    const value = params[name];
    return typeof value === 'number'
      ? formatNumber(value, locale, { useGrouping: false })
      : (value ?? '');
  });
}
