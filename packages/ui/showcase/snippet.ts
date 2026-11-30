export type PropValue = string | number | boolean | undefined;

/**
 * Builds the Vue usage line for the current playground props, leaving out props that equal their default:
 * `usageSnippet('AgButton', { variant: 'soft', loading: true }, { variant: 'primary', loading: false }, 'Save')`
 * gives `<AgButton variant="soft" loading>Save</AgButton>`.
 */
export function usageSnippet(
  tag: string,
  props: Record<string, PropValue>,
  defaults: Record<string, PropValue> = {},
  content?: string,
): string {
  const attrs: string[] = [];
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === '' || value === defaults[key]) continue;
    if (value === true) attrs.push(key);
    else if (value === false) attrs.push(`:${key}="false"`);
    else if (typeof value === 'number') attrs.push(`:${key}="${value}"`);
    else attrs.push(`${key}="${value}"`);
  }
  const open = attrs.length > 0 ? `<${tag} ${attrs.join(' ')}` : `<${tag}`;
  return content === undefined ? `${open} />` : `${open}>${content}</${tag}>`;
}
