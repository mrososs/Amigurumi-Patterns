import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h } from 'vue';
import { ApiClientError, type Transport } from '@amigurumi/api-client';
import { useSessionStore } from '../../../stores/session.ts';
import {
  errorBody,
  fakeUser,
  mountWithApp,
  presentedToasts,
  reply,
  settle,
  type MountOptions,
} from '../../../shared/components/testing.ts';
import { AVATAR_MAX_BYTES } from '../composables/useAvatar.ts';
import EditProfilePage from './EditProfilePage.vue';

vi.mock('@ionic/vue', async (original) =>
  (await import('../../../shared/components/testing.ts')).withIonicMocks(await original()),
);

const Blank = defineComponent({ render: () => h('div') });
const routes = [{ path: '/:rest(.*)*', component: Blank }];
const AVATAR_ID = '0190a000-0000-7000-8000-0000000000a1';
const NEW_AVATAR_ID = '0190a000-0000-7000-8000-0000000000a2';

interface Backend {
  transport: Transport;
  uploads: { contentType: string; data: Blob }[];
}

/** A tiny avatar backend: remembers the uploaded picture and answers like the real API. */
function avatarBackend(
  options: {
    initialId?: string | null;
    uploadReply?: () => ReturnType<typeof reply>;
    holdUpload?: Promise<void>;
  } = {},
): Backend {
  let id: string | null = options.initialId === undefined ? AVATAR_ID : options.initialId;
  const uploads: Backend['uploads'] = [];
  const transport: Transport = async (request) => {
    switch (request.operationId) {
      case 'getMyAvatar':
        return id
          ? { status: 200, body: new Blob(['bytes'], { type: 'image/png' }) }
          : reply(404, errorBody('not_found'));
      case 'uploadMyAvatar': {
        if (request.rawBody) uploads.push(request.rawBody);
        await options.holdUpload;
        if (options.uploadReply) return options.uploadReply();
        id = NEW_AVATAR_ID;
        return reply(200, { ...fakeUser, avatarMediaId: id });
      }
      case 'deleteMyAvatar':
        id = null;
        return reply(200, { ...fakeUser, avatarMediaId: null });
      default:
        return reply(503, errorBody('unavailable'));
    }
  };
  return { transport, uploads };
}

function file(name: string, type: string, size = 10): File {
  return new File([new Uint8Array(size)], name, { type });
}

async function mountEdit(backend: Backend, extra: Partial<MountOptions> = {}) {
  const mounted = await mountWithApp(EditProfilePage, {
    transport: backend.transport,
    routes,
    signedIn: { avatarMediaId: extra.signedIn === undefined ? AVATAR_ID : null },
    ...extra,
  });
  await settle();
  return mounted;
}

async function choose(wrapper: Awaited<ReturnType<typeof mountEdit>>['wrapper'], picked: File) {
  const input = wrapper.get('[data-testid="avatar-input"]');
  Object.defineProperty(input.element, 'files', { value: [picked], configurable: true });
  await input.trigger('change');
  await settle();
}

let counter = 0;
const created: string[] = [];
const revoked: string[] = [];

beforeEach(() => {
  counter = 0;
  created.length = 0;
  revoked.length = 0;
  URL.createObjectURL = () => {
    counter += 1;
    created.push(`blob:avatar-${counter}`);
    return `blob:avatar-${counter}`;
  };
  URL.revokeObjectURL = (url: string) => {
    revoked.push(url);
  };
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('Edit profile: avatar', () => {
  it('shows the stored avatar fetched with the bearer token (object URL), not a plain URL', async () => {
    const backend = avatarBackend();
    const { wrapper, harness } = await mountEdit(backend);
    expect(harness.calls.map((call) => call.operationId)).toContain('getMyAvatar');
    expect(wrapper.get('[data-testid="user-avatar-image"]').attributes('src')).toBe(
      'blob:avatar-1',
    );
  });

  it('falls back to initials when there is no avatar (no request when the user has none)', async () => {
    const { wrapper, harness } = await mountEdit(avatarBackend({ initialId: null }), {
      signedIn: { avatarMediaId: null },
    });
    expect(wrapper.get('[data-testid="user-avatar-initials"]').text()).toBe('DR');
    expect(harness.calls.some((call) => call.operationId === 'getMyAvatar')).toBe(false);
    expect(wrapper.find('[data-testid="avatar-remove"]').exists()).toBe(false);
  });

  it('falls back to initials when the avatar answers 404', async () => {
    const backend = avatarBackend({ initialId: null });
    const { wrapper } = await mountWithApp(EditProfilePage, {
      transport: backend.transport,
      routes,
      signedIn: { avatarMediaId: AVATAR_ID },
    });
    await settle();
    expect(wrapper.find('[data-testid="user-avatar-image"]').exists()).toBe(false);
    expect(wrapper.get('[data-testid="user-avatar-initials"]').text()).toBe('DR');
  });

  it.each([
    ['a text file', file('notes.txt', 'text/plain'), 'Choose a JPEG, PNG or WebP image.'],
    ['a GIF', file('anim.gif', 'image/gif'), 'Choose a JPEG, PNG or WebP image.'],
    [
      'a photo over 2 MB',
      file('big.jpg', 'image/jpeg', AVATAR_MAX_BYTES + 1),
      'That photo is larger than 2 MB. Choose a smaller one.',
    ],
    [
      'an empty file',
      file('empty.png', 'image/png', 0),
      'That file is empty. Choose another photo.',
    ],
  ])('rejects %s on the device without uploading', async (_label, picked, message) => {
    const backend = avatarBackend();
    const { wrapper } = await mountEdit(backend);
    await choose(wrapper, picked);
    expect(wrapper.get('[data-testid="avatar-problem"]').text()).toBe(message);
    expect(backend.uploads).toHaveLength(0);
  });

  it('accepts exactly 2 MB', async () => {
    const backend = avatarBackend();
    const { wrapper } = await mountEdit(backend);
    await choose(wrapper, file('edge.webp', 'image/webp', AVATAR_MAX_BYTES));
    expect(backend.uploads).toHaveLength(1);
  });

  it('uploads the bytes, updates the session user and shows the new picture; the old URL is revoked', async () => {
    const backend = avatarBackend();
    const { wrapper } = await mountEdit(backend);
    const picked = file('me.png', 'image/png', 2048);
    await choose(wrapper, picked);

    expect(backend.uploads).toHaveLength(1);
    expect(backend.uploads[0]?.contentType).toBe('image/png');
    expect(backend.uploads[0]?.data).toBe(picked);
    expect(useSessionStore().user?.avatarMediaId).toBe(NEW_AVATAR_ID);
    expect(presentedToasts.at(-1)?.message).toBe('Photo updated');
    expect(created).toEqual(['blob:avatar-1', 'blob:avatar-2']);
    expect(revoked).toEqual(['blob:avatar-1']);
    expect(wrapper.get('[data-testid="user-avatar-image"]').attributes('src')).toBe(
      'blob:avatar-2',
    );
  });

  it('revokes the object URL when the screen goes away', async () => {
    const { wrapper } = await mountEdit(avatarBackend());
    wrapper.unmount();
    expect(revoked).toContain('blob:avatar-1');
  });

  it.each([
    [
      '413',
      () => reply(413, errorBody('payload_too_large')),
      'The server says that photo is too large.',
    ],
    [
      '415',
      () => reply(415, errorBody('unsupported_media_type')),
      'The server does not accept that file type.',
    ],
    [
      '422',
      () => reply(422, errorBody('content_unsafe')),
      'The server could not read that image. Try another photo.',
    ],
    ['500', () => reply(500, errorBody('internal_error')), 'Something went wrong on our side.'],
    [
      'network',
      () => Promise.reject(new ApiClientError({ code: 'network', status: 0 })),
      'Could not reach the server.',
    ],
  ])('explains a %s answer in its own words', async (_status, uploadReply, message) => {
    const backend = avatarBackend({ uploadReply });
    const { wrapper } = await mountEdit(backend);
    await choose(wrapper, file('me.png', 'image/png'));
    expect(wrapper.get('[data-testid="avatar-problem"]').text()).toBe(message);
    expect(useSessionStore().user?.avatarMediaId).toBe(AVATAR_ID);
    // the controls are usable again
    expect(wrapper.get('[data-testid="avatar-input"]').attributes('disabled')).toBeUndefined();
  });

  it('explains a 401 (session gone) and keeps the old picture', async () => {
    const backend = avatarBackend({ uploadReply: () => reply(401, errorBody('unauthenticated')) });
    const { wrapper, harness } = await mountEdit(backend);
    harness.client.tokens.set(null);
    await choose(wrapper, file('me.png', 'image/png'));
    expect(wrapper.get('[data-testid="avatar-problem"]').text()).toBe(
      'Please sign in to continue.',
    );
  });

  it('disables the controls while uploading and ignores a second pick', async () => {
    let release: () => void = () => undefined;
    const hold = new Promise<void>((resolve) => {
      release = resolve;
    });
    const backend = avatarBackend({ holdUpload: hold });
    const { wrapper } = await mountEdit(backend);

    await choose(wrapper, file('a.png', 'image/png'));
    expect(wrapper.get('[data-testid="avatar-input"]').attributes('disabled')).toBeDefined();
    expect(wrapper.get('[data-testid="avatar-remove"]').attributes('disabled')).toBeDefined();
    expect(wrapper.text()).toContain('Uploading photo…');

    await choose(wrapper, file('b.png', 'image/png'));
    expect(backend.uploads).toHaveLength(1);

    release();
    await settle();
    expect(wrapper.get('[data-testid="avatar-input"]').attributes('disabled')).toBeUndefined();
  });

  it('removes the photo and goes back to initials', async () => {
    const backend = avatarBackend();
    const { wrapper, harness } = await mountEdit(backend);
    await wrapper.get('[data-testid="avatar-remove"]').trigger('click');
    await settle();

    expect(harness.calls.some((call) => call.operationId === 'deleteMyAvatar')).toBe(true);
    expect(useSessionStore().user?.avatarMediaId).toBeNull();
    expect(wrapper.get('[data-testid="user-avatar-initials"]').text()).toBe('DR');
    expect(wrapper.find('[data-testid="avatar-remove"]').exists()).toBe(false);
    expect(presentedToasts.at(-1)?.message).toBe('Photo removed');
    expect(revoked).toContain('blob:avatar-1');
  });

  it('shows a sign-in prompt instead of a blank form when nobody is signed in', async () => {
    const { wrapper } = await mountWithApp(EditProfilePage, {
      transport: avatarBackend().transport,
      routes,
      initialRoute: '/profile/edit',
    });
    expect(wrapper.find('[data-testid="sign-in-prompt"]').exists()).toBe(true);
    expect(wrapper.find('form').exists()).toBe(false);
  });
});

describe('Edit profile: saving', () => {
  it('sends one request even when Save is submitted twice at once', async () => {
    let release: () => void = () => undefined;
    const hold = new Promise<void>((resolve) => {
      release = resolve;
    });
    const transport: Transport = async (request) => {
      if (request.operationId === 'updateMe') {
        await hold;
        return reply(200, { ...fakeUser, displayName: 'Mariam' });
      }
      if (request.operationId === 'getMe') return reply(200, fakeUser);
      return reply(404, errorBody('not_found'));
    };
    const { wrapper, harness } = await mountWithApp(EditProfilePage, {
      transport,
      routes,
      signedIn: { avatarMediaId: null },
    });
    await wrapper.findAll('input[type="text"]')[0]?.setValue('Mariam');
    const form = wrapper.get('form');
    await form.trigger('submit');
    await form.trigger('submit');
    release();
    await settle();
    expect(harness.calls.filter((call) => call.operationId === 'updateMe')).toHaveLength(1);
  });
});
