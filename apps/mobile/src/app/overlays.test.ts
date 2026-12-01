import { afterEach, describe, expect, it, vi } from 'vitest';
import { dismissTopOverlay } from './overlays.ts';

// No Ionic import here: the real web components would replace these plain elements.
afterEach(() => {
  document.body.innerHTML = '';
});

describe('overlays', () => {
  function overlay(tag: string, props: Record<string, unknown>) {
    const el = document.createElement(tag);
    Object.assign(el, { overlayIndex: 1, dismiss: vi.fn(() => Promise.resolve(true)), ...props });
    document.body.append(el);
    return el as HTMLElement & { dismiss: ReturnType<typeof vi.fn> };
  }

  it('closes the topmost presented overlay with the backdrop role', () => {
    const sheet = overlay('ion-modal', { backdropDismiss: true });
    const alert = overlay('ion-alert', { backdropDismiss: true });
    expect(dismissTopOverlay()).toBe(true);
    expect(alert.dismiss).toHaveBeenCalledWith(undefined, 'backdrop');
    expect(sheet.dismiss).not.toHaveBeenCalled();
  });

  it('skips toasts and overlays that are not presented', () => {
    const sheet = overlay('ion-modal', { backdropDismiss: true });
    overlay('ion-toast', { backdropDismiss: true });
    const hidden = overlay('ion-modal', { backdropDismiss: true });
    hidden.classList.add('overlay-hidden');
    overlay('ion-popover', { overlayIndex: 0 });
    expect(dismissTopOverlay()).toBe(true);
    expect(sheet.dismiss).toHaveBeenCalledTimes(1);
    expect(hidden.dismiss).not.toHaveBeenCalled();
  });

  it('uses up the press for an overlay that cannot be dismissed, without dismissing it', () => {
    const loading = overlay('ion-loading', { backdropDismiss: false });
    expect(dismissTopOverlay()).toBe(true);
    expect(loading.dismiss).not.toHaveBeenCalled();
  });

  it('reports false when there is no overlay, including when only a toast is on screen', () => {
    expect(dismissTopOverlay()).toBe(false);
    overlay('ion-toast', {});
    expect(dismissTopOverlay()).toBe(false);
  });
});
