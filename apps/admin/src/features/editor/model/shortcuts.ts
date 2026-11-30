/** Tiptap shortcut (`Mod-Alt-c`) to a display label (`Ctrl+Alt+C`, or `⌘⌥C` on macOS). */
export function formatShortcut(keys: string, mac = isMac()): string {
  const parts = keys.split('-');
  const key = parts.pop() ?? '';
  const names = parts.map((part) => {
    if (part === 'Mod') return mac ? '⌘' : 'Ctrl';
    if (part === 'Alt') return mac ? '⌥' : 'Alt';
    if (part === 'Shift') return mac ? '⇧' : 'Shift';
    return part;
  });
  const label = key.length === 1 ? key.toUpperCase() : key;
  return mac ? `${names.join('')}${label}` : [...names, label].join('+');
}

function isMac(): boolean {
  return typeof navigator !== 'undefined' && /mac|iphone|ipad/iu.test(navigator.platform);
}

/** Shortcuts the editor binds (see the extension definitions and Tiptap defaults). */
export const SHORTCUTS = {
  bold: 'Mod-b',
  italic: 'Mod-i',
  link: 'Mod-k',
  stitch: 'Mod-Alt-c',
  heading2: 'Mod-Alt-2',
  heading3: 'Mod-Alt-3',
  paragraph: 'Mod-Alt-0',
  bulletList: 'Mod-Shift-8',
  orderedList: 'Mod-Shift-7',
  undo: 'Mod-z',
  redo: 'Mod-Shift-z',
  rtl: 'Mod-Alt-r',
  ltr: 'Mod-Alt-l',
} as const;
