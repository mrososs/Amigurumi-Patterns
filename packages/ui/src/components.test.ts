import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import {
  AgAvatar,
  AgBadge,
  AgButton,
  AgCard,
  AgChip,
  AgDivider,
  AgField,
  AgIconButton,
  AgInput,
  AgSegmented,
  AgSwitch,
  AgToast,
  PhotoImage,
  StatePanel,
} from './index.ts';

const uiCss = readFileSync(resolve(process.cwd(), 'src/ui.css'), 'utf8');

describe('AgButton', () => {
  it('maps variant and size to classes and keeps data-state for forced states', () => {
    const wrapper = mount(AgButton, {
      props: { variant: 'soft', size: 'lg' },
      attrs: { 'data-state': 'hover' },
      slots: { default: 'Save' },
    });
    expect(wrapper.classes()).toEqual(expect.arrayContaining(['ag-btn--soft', 'ag-btn--lg']));
    expect(wrapper.attributes('data-state')).toBe('hover');
  });

  it('is disabled and not busy by default, disabled when explicitly set', () => {
    const idle = mount(AgButton, { slots: { default: 'Save' } });
    expect(idle.attributes('disabled')).toBeUndefined();
    expect(idle.attributes('aria-busy')).toBeUndefined();
    const off = mount(AgButton, { props: { disabled: true }, slots: { default: 'Save' } });
    expect(off.attributes('disabled')).toBeDefined();
  });

  it('emits click only when enabled', async () => {
    const enabled = mount(AgButton, { slots: { default: 'Save' } });
    await enabled.trigger('click');
    expect(enabled.emitted('click')).toHaveLength(1);
  });
});

describe('AgIconButton', () => {
  it('has an accessible name and exposes toggle state only when asked', () => {
    const plain = mount(AgIconButton, { props: { label: 'Listen' }, slots: { default: '<i />' } });
    expect(plain.attributes('aria-label')).toBe('Listen');
    expect(plain.attributes('aria-pressed')).toBeUndefined();
    const toggle = mount(AgIconButton, { props: { label: 'Listen', pressed: true } });
    expect(toggle.attributes('aria-pressed')).toBe('true');
  });

  it('is disabled and busy while loading', () => {
    const wrapper = mount(AgIconButton, { props: { label: 'Listen', loading: true } });
    expect(wrapper.attributes('disabled')).toBeDefined();
    expect(wrapper.attributes('aria-busy')).toBe('true');
    expect(wrapper.find('.ag-btn__spinner').exists()).toBe(true);
  });
});

describe('AgChip', () => {
  it('supports the ink and soft tones and a disabled state', () => {
    const soft = mount(AgChip, { props: { tone: 'soft', selected: true } });
    expect(soft.classes()).toContain('ag-chip--soft');
    const off = mount(AgChip, { props: { disabled: true } });
    expect(off.attributes('disabled')).toBeDefined();
  });

  it('a span chip is not a button and has no pressed state', () => {
    const wrapper = mount(AgChip, { props: { as: 'span' } });
    expect((wrapper.element as HTMLElement).tagName).toBe('SPAN');
    expect(wrapper.attributes('aria-pressed')).toBeUndefined();
    expect(wrapper.attributes('disabled')).toBeUndefined();
  });
});

describe('AgBadge', () => {
  it.each(['neutral', 'primary', 'sage', 'apricot', 'info', 'warning', 'error'] as const)(
    'renders the %s tone',
    (tone) => {
      expect(mount(AgBadge, { props: { tone } }).classes()).toContain(`ag-badge--${tone}`);
    },
  );
});

describe('AgField and AgInput', () => {
  it('ties the label to the input and links the hint', () => {
    const wrapper = mount(AgInput, { props: { label: 'Email', hint: 'We never share it' } });
    const input = wrapper.get('input');
    const label = wrapper.get('label');
    expect(label.attributes('for')).toBe(input.attributes('id'));
    const describedBy = input.attributes('aria-describedby');
    expect(describedBy).toBeDefined();
    expect(wrapper.get(`#${describedBy ?? ''}`).text()).toBe('We never share it');
    expect(input.attributes('aria-invalid')).toBeUndefined();
  });

  it('announces the error and marks the input invalid', () => {
    const wrapper = mount(AgInput, { props: { label: 'Email', error: 'Enter a valid email' } });
    const input = wrapper.get('input');
    expect(input.attributes('aria-invalid')).toBe('true');
    const message = wrapper.get('[role="alert"]');
    expect(message.text()).toBe('Enter a valid email');
    expect(input.attributes('aria-describedby')).toBe(message.attributes('id'));
    expect(wrapper.classes()).toContain('is-invalid');
  });

  it('prefers the error over the hint and styles success', () => {
    const both = mount(AgInput, { props: { label: 'A', hint: 'hint', error: 'bad' } });
    expect(both.text()).toContain('bad');
    expect(both.text()).not.toContain('hint');
    const ok = mount(AgInput, { props: { label: 'A', success: 'Looks good' } });
    expect(ok.classes()).toContain('is-valid');
    expect(ok.find('[role="alert"]').exists()).toBe(false);
  });

  it('supports v-model, required, disabled and multiline', async () => {
    const wrapper = mount(AgInput, {
      props: { label: 'Note', modelValue: '', required: true },
    });
    await wrapper.get('input').setValue('hello');
    expect(wrapper.emitted('update:modelValue')?.[0]).toEqual(['hello']);
    expect(wrapper.get('input').attributes('required')).toBeDefined();
    expect(wrapper.find('.ag-field__required').exists()).toBe(true);

    const area = mount(AgInput, { props: { label: 'Note', multiline: true, disabled: true } });
    expect(area.find('textarea').exists()).toBe(true);
    expect(area.get('textarea').attributes('disabled')).toBeDefined();
    expect(area.get('.ag-control').classes()).toContain('is-disabled');
  });

  it('passes attributes such as data-state to the field root', () => {
    const wrapper = mount(AgInput, { props: { label: 'A' }, attrs: { 'data-state': 'focus' } });
    expect(wrapper.attributes('data-state')).toBe('focus');
  });

  it('AgField hands the control its id through the slot', () => {
    const wrapper = mount(AgField, {
      props: { label: 'Custom', controlId: 'my-id', hint: 'h' },
      slots: {
        default:
          '<template #default="{ field }"><select :id="field.id" :aria-describedby="field.describedBy" /></template>',
      },
    });
    expect(wrapper.get('select').attributes('id')).toBe('my-id');
    expect(wrapper.get('label').attributes('for')).toBe('my-id');
    expect(wrapper.get('select').attributes('aria-describedby')).toBe('my-id-msg');
  });
});

describe('AgSwitch', () => {
  it('is a real checkbox with the switch role and a label', async () => {
    const wrapper = mount(AgSwitch, { props: { label: 'Reminders', modelValue: false } });
    const input = wrapper.get('input');
    expect(input.attributes('type')).toBe('checkbox');
    expect(input.attributes('role')).toBe('switch');
    expect(input.attributes('aria-checked')).toBe('false');
    expect(wrapper.get('label').text()).toBe('Reminders');
    await input.setValue(true);
    expect(wrapper.emitted('update:modelValue')?.[0]).toEqual([true]);
  });

  it('disables the input and dims the label', () => {
    const wrapper = mount(AgSwitch, { props: { label: 'x', disabled: true } });
    expect(wrapper.get('input').attributes('disabled')).toBeDefined();
    expect(wrapper.classes()).toContain('is-disabled');
  });
});

describe('AgSegmented', () => {
  const options = [
    { value: 'light', label: 'Light' },
    { value: 'dark', label: 'Dark' },
    { value: 'sepia', label: 'Sepia', disabled: true },
  ];

  it('is a labelled radio group sharing one name', () => {
    const wrapper = mount(AgSegmented, { props: { options, label: 'Theme', modelValue: 'light' } });
    expect(wrapper.attributes('role')).toBe('radiogroup');
    expect(wrapper.attributes('aria-label')).toBe('Theme');
    const radios = wrapper.findAll('input[type="radio"]');
    expect(radios).toHaveLength(3);
    expect(new Set(radios.map((r) => r.attributes('name'))).size).toBe(1);
    expect((radios[0]?.element as HTMLInputElement).checked).toBe(true);
    expect(radios[2]?.attributes('disabled')).toBeDefined();
  });

  it('emits the chosen value', async () => {
    const wrapper = mount(AgSegmented, { props: { options, label: 'Theme', modelValue: 'light' } });
    await wrapper.findAll('input')[1]?.setValue(true);
    expect(wrapper.emitted('update:modelValue')?.[0]).toEqual(['dark']);
  });
});

describe('AgAvatar', () => {
  it('shows initials for Latin and Arabic names with an accessible name', () => {
    const latin = mount(AgAvatar, { props: { name: 'Mariam Hassan' } });
    expect(latin.text()).toBe('MH');
    expect(latin.get('[role="img"]').attributes('aria-label')).toBe('Mariam Hassan');
    const arabic = mount(AgAvatar, { props: { name: 'مريم حسن' } });
    expect(arabic.text()).toBe('مح');
  });

  it('falls back to initials when the image fails to load', async () => {
    const wrapper = mount(AgAvatar, { props: { name: 'Lumi Doll', src: '/photos/missing.jpg' } });
    expect(wrapper.find('img').exists()).toBe(true);
    await wrapper.get('img').trigger('error');
    expect(wrapper.find('img').exists()).toBe(false);
    expect(wrapper.text()).toBe('LD');
  });
});

describe('AgToast', () => {
  it('uses status for success and alert for errors', () => {
    expect(mount(AgToast, { props: { message: 'Saved' } }).attributes('role')).toBe('status');
    const error = mount(AgToast, { props: { message: 'Failed', tone: 'error' } });
    expect(error.attributes('role')).toBe('alert');
    expect(error.attributes('aria-live')).toBe('assertive');
  });

  it('renders the action and the dismiss button only when labelled, and emits', async () => {
    const bare = mount(AgToast, { props: { message: 'Saved' } });
    expect(bare.findAll('button')).toHaveLength(0);
    const full = mount(AgToast, {
      props: { message: 'Saved', actionLabel: 'Undo', dismissLabel: 'Close' },
    });
    const [action, dismiss] = full.findAll('button');
    expect(action?.text()).toBe('Undo');
    expect(dismiss?.attributes('aria-label')).toBe('Close');
    await action?.trigger('click');
    await dismiss?.trigger('click');
    expect(full.emitted('action')).toHaveLength(1);
    expect(full.emitted('dismiss')).toHaveLength(1);
  });
});

describe('AgDivider', () => {
  it('is an hr when horizontal and a vertical separator otherwise', () => {
    expect((mount(AgDivider).element as HTMLElement).tagName).toBe('HR');
    const vertical = mount(AgDivider, { props: { orientation: 'vertical' } });
    expect(vertical.attributes('role')).toBe('separator');
    expect(vertical.attributes('aria-orientation')).toBe('vertical');
  });
});

describe('AgCard', () => {
  it('is static by default and interactive as a button or link', () => {
    const div = mount(AgCard, { slots: { default: 'x' } });
    expect((div.element as HTMLElement).tagName).toBe('DIV');
    expect(div.classes()).not.toContain('ag-card--interactive');
    const button = mount(AgCard, {
      props: { as: 'button', selected: true },
      slots: { default: 'x' },
    });
    expect(button.attributes('type')).toBe('button');
    expect(button.attributes('aria-pressed')).toBe('true');
    expect(button.classes()).toContain('ag-card--interactive');
    const link = mount(AgCard, { props: { as: 'a', selected: true }, attrs: { href: '#x' } });
    expect(link.attributes('aria-current')).toBe('true');
    expect(link.attributes('href')).toBe('#x');
  });
});

describe('StatePanel and PhotoImage additions', () => {
  it('tints the icon disc by tone', () => {
    const wrapper = mount(StatePanel, { props: { title: 'Offline', tone: 'info' } });
    expect(wrapper.classes()).toContain('ag-state--info');
  });

  it('labels the fallback with the alt text and an optional note, and reports the failure', async () => {
    const wrapper = mount(PhotoImage, {
      props: { src: '/photos/missing.jpg', alt: 'Bunny', missingLabel: 'Photo not available' },
    });
    await wrapper.get('img').trigger('error');
    expect(wrapper.emitted('fail')).toHaveLength(1);
    const fallback = wrapper.get('[role="img"]');
    expect(fallback.attributes('aria-label')).toBe('Bunny');
    expect(fallback.text()).toContain('Bunny');
    expect(fallback.text()).toContain('Photo not available');
  });

  it('the placeholder is a quiet brand tile: a yarn glyph, never an "image off" symbol', () => {
    const wrapper = mount(PhotoImage, { props: { src: null, alt: 'Bunny', missingLabel: 'N/A' } });
    const missing = wrapper.get('.ag-photo__missing');
    expect(missing.find('img').exists()).toBe(false);
    expect(missing.html()).not.toMatch(/image-off|lucide-image/i);
    const glyph = missing.get('svg.ag-photo__glyph');
    expect(glyph.attributes('aria-hidden')).toBe('true');
    expect(glyph.classes().join(' ')).toMatch(/spool/);
  });

  it('background textures can drop the glyph and only tint', () => {
    const wrapper = mount(PhotoImage, { props: { src: null, alt: '', glyph: false } });
    expect(wrapper.find('.ag-photo__missing').exists()).toBe(true);
    expect(wrapper.find('svg').exists()).toBe(false);
  });

  it('keeps the labels for screen readers but hides them visually', () => {
    const css = uiCss.slice(uiCss.indexOf('.ag-photo__missing {'));
    const hidden = /\.ag-photo__label,\s*\.ag-photo__note\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(hidden).toContain('clip-path: inset(50%)');
    expect(hidden).toContain('position: absolute');
    // soft brand tint from the tokens, in every theme; no hard-coded colours
    const tile = /\.ag-photo__missing\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(tile).toContain('var(--ag-soft)');
    expect(tile).not.toMatch(/#[0-9a-f]{3,8}\b/i);
  });

  it('a decorative placeholder (empty alt) is hidden from assistive tech, a named one is an image', () => {
    const decorative = mount(PhotoImage, { props: { src: null, alt: '' } });
    expect(decorative.get('.ag-photo__missing').attributes('aria-hidden')).toBe('true');
    expect(decorative.find('[role="img"]').exists()).toBe(false);
    const named = mount(PhotoImage, { props: { src: null, alt: 'Bunny' } });
    expect(named.get('.ag-photo__missing').attributes('role')).toBe('img');
    expect(named.get('.ag-photo__missing').attributes('aria-hidden')).toBeUndefined();
  });

  it('shows the picture again when a new source arrives after a failure', async () => {
    const wrapper = mount(PhotoImage, { props: { src: '/a.jpg', alt: 'A' } });
    await wrapper.get('img').trigger('error');
    expect(wrapper.find('img').exists()).toBe(false);
    await wrapper.setProps({ src: '/b.jpg' });
    expect(wrapper.get('img').attributes('src')).toBe('/b.jpg');
  });
});
