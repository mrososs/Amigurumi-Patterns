/**
 * Push notifications (Firebase Cloud Messaging).
 *
 * REAL IMPLEMENTATION (later task, must be tested on an Android device): a Capacitor push plugin that asks for the
 * notification permission, registers the device with FCM and delivers the token to `registerDevice` on the API.
 * Local reminder delivery (see `features/library` Reminders) will use the same plugin family.
 *
 * The web fallback reports `supported: false` and never pretends a token exists.
 */
export type PushPermission = 'granted' | 'denied' | 'prompt' | 'unsupported';

export interface PushMessage {
  title: string;
  body: string;
  /** App route to open when the notification is tapped, e.g. `/pattern/<id>`. */
  route?: string;
}

export interface PushService {
  readonly supported: boolean;
  getPermission(): Promise<PushPermission>;
  requestPermission(): Promise<PushPermission>;
  /** FCM registration token, or `null` when unsupported or not permitted. */
  getToken(): Promise<string | null>;
  /** Subscribe to notifications received while the app is open. Returns the unsubscribe function. */
  onMessage(listener: (message: PushMessage) => void): () => void;
}

export function createWebPush(): PushService {
  return {
    supported: false,
    getPermission: () => Promise.resolve('unsupported'),
    requestPermission: () => Promise.resolve('unsupported'),
    getToken: () => Promise.resolve(null),
    onMessage: () => () => undefined,
  };
}
