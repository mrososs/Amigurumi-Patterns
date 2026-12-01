export type DemoState =
  | 'default'
  | 'hover'
  | 'focus'
  | 'pressed'
  | 'selected'
  | 'disabled'
  | 'loading'
  | 'error'
  | 'success';

export type ForcedState = 'hover' | 'focus' | 'pressed';

/** The `data-state` hook of ui.css for states that otherwise need a real pointer or keyboard. */
export function forced(state: DemoState): ForcedState | undefined {
  return state === 'hover' || state === 'focus' || state === 'pressed' ? state : undefined;
}
