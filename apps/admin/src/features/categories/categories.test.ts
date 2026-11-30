import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { flushPromises } from '@vue/test-utils';
import type { Category } from '@amigurumi/contracts';
import {
  createHarness,
  failure,
  ok,
  setViewport,
  settle,
  type Handlers,
} from '../../shared/testing/harness.ts';
import {
  categoryInput,
  emptyCategoryForm,
  moveCategory,
  slugify,
  validateCategory,
  validateTag,
  emptyTagForm,
} from './model.ts';
import CategoriesPage from './pages/CategoriesPage.vue';

function category(n: number, sortOrder = n, patternCount = 0): Category {
  return {
    id: `0198f0a0-0000-7000-8000-0000000000${String(n).padStart(2, '0')}`,
    slug: `cat-${n}`,
    name: { ar: `قسم ${n}`, en: `Category ${n}` },
    description: null,
    coverMediaId: null,
    sortOrder,
    patternCount,
  };
}

const validForm = () => ({
  ...emptyCategoryForm(3),
  nameEn: 'Animals',
  nameAr: 'حيوانات',
  slug: 'animals',
});

describe('category form validation (contract schemas)', () => {
  it('accepts a complete form and builds the request body', () => {
    expect(validateCategory(validForm())).toEqual({});
    expect(categoryInput(validForm())).toEqual({
      slug: 'animals',
      name: { ar: 'حيوانات', en: 'Animals' },
      description: null,
      coverMediaId: null,
      sortOrder: 3,
    });
  });

  it('rejects names that are missing in either language', () => {
    expect(validateCategory({ ...validForm(), nameEn: ' ' })).toEqual({ nameEn: true });
    expect(validateCategory({ ...validForm(), nameAr: '' })).toEqual({ nameAr: true });
  });

  it.each(['', 'Has Space', 'double--hyphen', '-leading', 'trailing-', 'under_score', 'a/b'])(
    'rejects the slug "%s"',
    (slug) => {
      expect(validateCategory({ ...validForm(), slug })).toMatchObject({ slug: true });
    },
  );

  it.each(['animals', 'baby-rattles', 'أرانب', 'set-2'])('accepts the slug "%s"', (slug) => {
    expect(validateCategory({ ...validForm(), slug })).toEqual({});
  });

  it('sends a description only when one is filled in', () => {
    expect(categoryInput({ ...validForm(), descEn: 'Soft toys' }).description).toEqual({
      ar: '',
      en: 'Soft toys',
    });
    expect(validateCategory({ ...validForm(), descEn: 'x'.repeat(401) })).toEqual({ descEn: true });
  });

  it('validates tags with the tag schema', () => {
    expect(
      validateTag({ ...emptyTagForm(), nameEn: 'bunny', nameAr: 'أرنب', slug: 'bunny' }),
    ).toEqual({});
    expect(validateTag({ ...emptyTagForm(), nameEn: 'bunny' })).toEqual({
      nameAr: true,
      slug: true,
    });
  });
});

describe('slugify', () => {
  it('turns a name into a URL slug', () => {
    expect(slugify('Baby & Rattles!')).toBe('baby-rattles');
    expect(slugify('  Café   crème ')).toBe('cafe-creme');
    expect(slugify('---')).toBe('');
  });
});

describe('moveCategory', () => {
  const sorted = [category(1, 0), category(2, 1), category(3, 2)];

  it('swaps the order values of neighbours', () => {
    expect(moveCategory(sorted, 1, -1)).toEqual([
      { id: sorted[1]?.id, sortOrder: 0 },
      { id: sorted[0]?.id, sortOrder: 1 },
    ]);
  });

  it('does nothing at the ends', () => {
    expect(moveCategory(sorted, 0, -1)).toEqual([]);
    expect(moveCategory(sorted, 2, 1)).toEqual([]);
  });

  it('breaks ties so the moved category really changes place', () => {
    const tied = [category(1, 5), category(2, 5)];
    expect(moveCategory(tied, 1, -1)).toEqual([{ id: tied[0]?.id, sortOrder: 6 }]);
  });
});

describe('CategoriesPage', () => {
  beforeEach(() => {
    setViewport(true);
  });
  afterEach(() => {
    document.body.innerHTML = '';
  });

  async function mountPage(extra: Handlers = {}) {
    const h = createHarness({
      role: 'owner',
      handlers: {
        listCategories: () => ok({ items: [category(1, 0, 4), category(2, 1, 0)] }),
        listTags: () => ok({ items: [] }),
        adminListMedia: () => ok({ items: [], page: 1, pageSize: 100, total: 0, hasMore: false }),
        ...extra,
      },
    });
    const wrapper = h.mountPage(CategoriesPage);
    await flushPromises();
    await settle();
    return { h, wrapper };
  }

  it('does not call the API when the form is invalid and flags the fields', async () => {
    const { h, wrapper } = await mountPage({ adminCreateCategory: () => ok(category(9), 201) });
    await wrapper.find('.adm-head button').trigger('click');
    await settle();
    const form = document.body.querySelector('form') ?? wrapper.find('form').element;
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    await settle();
    expect(h.calls.some((c) => c.operationId === 'adminCreateCategory')).toBe(false);
    expect(wrapper.findAll('[aria-invalid="true"]').length).toBeGreaterThanOrEqual(3);
  });

  it('creates a category from the form, deriving the slug from the English name', async () => {
    let body: unknown;
    const { h, wrapper } = await mountPage({
      adminCreateCategory: (request) => {
        body = request.body;
        return ok(category(9), 201);
      },
    });
    await wrapper.find('.adm-head button').trigger('click');
    await settle();
    const inputs = wrapper.findAll('form input[type="text"]');
    await inputs[0]?.setValue('Baby Rattles');
    await inputs[1]?.setValue('خشخيشات');
    expect((inputs[2]?.element as HTMLInputElement).value).toBe('baby-rattles');
    await wrapper.find('form').trigger('submit');
    await flushPromises();
    await settle();

    expect(body).toMatchObject({
      slug: 'baby-rattles',
      name: { en: 'Baby Rattles', ar: 'خشخيشات' },
      sortOrder: 2,
    });
    expect(h.calls.some((c) => c.operationId === 'adminCreateCategory')).toBe(true);
  });

  it('explains a slug that is already taken (409) on the slug field', async () => {
    const { wrapper } = await mountPage({ adminCreateCategory: () => failure('conflict', 409) });
    await wrapper.find('.adm-head button').trigger('click');
    await settle();
    const inputs = wrapper.findAll('form input[type="text"]');
    await inputs[0]?.setValue('Dolls');
    await inputs[1]?.setValue('دمى');
    await wrapper.find('form').trigger('submit');
    await flushPromises();
    await settle();
    expect(wrapper.text()).toContain('That address is already used by another category.');
  });

  it('shows the conflict message when deleting a category that still has patterns', async () => {
    const { wrapper } = await mountPage({ adminDeleteCategory: () => failure('conflict', 409) });
    await wrapper.find('button[aria-label^="Delete Category 1"]').trigger('click');
    await settle();
    const confirm = [
      ...document.body.querySelectorAll<HTMLButtonElement>('[role="dialog"] button'),
    ].find((b) => b.textContent.includes('Delete category'));
    confirm?.click();
    await flushPromises();
    await settle();
    expect(document.body.querySelector('[role="dialog"] [role="alert"]')?.textContent).toBe(
      'This category still has patterns. Move or delete them first.',
    );
  });

  it('is read-only for analysts', async () => {
    const h = createHarness({
      role: 'analyst',
      handlers: {
        listCategories: () => ok({ items: [category(1)] }),
        listTags: () => ok({ items: [] }),
        adminListMedia: () => ok({ items: [], page: 1, pageSize: 100, total: 0, hasMore: false }),
      },
    });
    const wrapper = h.mountPage(CategoriesPage);
    await flushPromises();
    await settle();
    expect(wrapper.find('.adm-head button').exists()).toBe(false);
    expect(wrapper.find('button[aria-label^="Edit"]').exists()).toBe(false);
    expect(wrapper.text()).toContain('Only owners and editors can change categories and tags.');
  });
});
