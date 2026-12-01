/** Writes text to the clipboard. Falls back to a hidden textarea where the async API is unavailable (plain http). */
export async function copyText(value: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    const area = document.createElement('textarea');
    area.value = value;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.insetBlockStart = '-1000px';
    document.body.appendChild(area);
    area.select();
    try {
      // Only reached where the async API is unavailable (plain http on a LAN address).
      // eslint-disable-next-line @typescript-eslint/no-deprecated
      return document.execCommand('copy');
    } finally {
      area.remove();
    }
  }
}
