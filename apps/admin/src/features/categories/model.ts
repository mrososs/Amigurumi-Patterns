import { CategoryInputSchema, TagInputSchema, type Category, type Tag } from '@amigurumi/contracts';

export interface CategoryForm {
  nameEn: string;
  nameAr: string;
  slug: string;
  descEn: string;
  descAr: string;
  coverMediaId: string;
  sortOrder: number;
}

export type CategoryField = 'nameEn' | 'nameAr' | 'slug' | 'descEn' | 'descAr' | 'sortOrder';
export type FieldErrors<K extends string> = Partial<Record<K, true>>;

export function emptyCategoryForm(nextOrder = 0): CategoryForm {
  return {
    nameEn: '',
    nameAr: '',
    slug: '',
    descEn: '',
    descAr: '',
    coverMediaId: '',
    sortOrder: nextOrder,
  };
}

export function categoryToForm(category: Category): CategoryForm {
  return {
    nameEn: category.name.en,
    nameAr: category.name.ar,
    slug: category.slug,
    descEn: category.description?.en ?? '',
    descAr: category.description?.ar ?? '',
    coverMediaId: category.coverMediaId ?? '',
    sortOrder: category.sortOrder,
  };
}

/** URL slug from an English name: lowercase words joined by single hyphens. */
export function slugify(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
}

/** Request body for create and replace. Descriptions are `null` when both languages are empty. */
export function categoryInput(form: CategoryForm) {
  const en = form.descEn.trim();
  const ar = form.descAr.trim();
  return {
    slug: form.slug.trim(),
    name: { ar: form.nameAr.trim(), en: form.nameEn.trim() },
    description: en || ar ? { ar, en } : null,
    coverMediaId: form.coverMediaId || null,
    sortOrder: Number.isFinite(form.sortOrder) ? Math.trunc(form.sortOrder) : 0,
  };
}

/** Validates with the contract schema and reports which fields are wrong. */
export function validateCategory(form: CategoryForm): FieldErrors<CategoryField> {
  const parsed = CategoryInputSchema.safeParse(categoryInput(form));
  const errors: FieldErrors<CategoryField> = {};
  if (parsed.success) return errors;
  for (const issue of parsed.error.issues) {
    const [head, tail] = issue.path;
    if (head === 'slug') errors.slug = true;
    else if (head === 'name' && tail === 'en') errors.nameEn = true;
    else if (head === 'name' && tail === 'ar') errors.nameAr = true;
    else if (head === 'description' && tail === 'en') errors.descEn = true;
    else if (head === 'description' && tail === 'ar') errors.descAr = true;
    else if (head === 'sortOrder') errors.sortOrder = true;
  }
  return errors;
}

export interface TagForm {
  nameEn: string;
  nameAr: string;
  slug: string;
}
export type TagField = 'nameEn' | 'nameAr' | 'slug';

export const emptyTagForm = (): TagForm => ({ nameEn: '', nameAr: '', slug: '' });
export const tagToForm = (tag: Tag): TagForm => ({
  nameEn: tag.name.en,
  nameAr: tag.name.ar,
  slug: tag.slug,
});

export function tagInput(form: TagForm) {
  return {
    slug: form.slug.trim(),
    name: { ar: form.nameAr.trim(), en: form.nameEn.trim() },
  };
}

export function validateTag(form: TagForm): FieldErrors<TagField> {
  const parsed = TagInputSchema.safeParse(tagInput(form));
  const errors: FieldErrors<TagField> = {};
  if (parsed.success) return errors;
  for (const issue of parsed.error.issues) {
    const [head, tail] = issue.path;
    if (head === 'slug') errors.slug = true;
    else if (head === 'name' && tail === 'en') errors.nameEn = true;
    else if (head === 'name' && tail === 'ar') errors.nameAr = true;
  }
  return errors;
}

/**
 * Swaps the position of the category at `index` with its neighbour. Returns the categories whose `sortOrder`
 * changes. When two share a value the moved one is nudged past it so the order is always strict.
 */
export function moveCategory(
  sorted: readonly Category[],
  index: number,
  direction: -1 | 1,
): { id: string; sortOrder: number }[] {
  const a = sorted[index];
  const b = sorted[index + direction];
  if (!a || !b) return [];
  if (a.sortOrder !== b.sortOrder) {
    return [
      { id: a.id, sortOrder: b.sortOrder },
      { id: b.id, sortOrder: a.sortOrder },
    ];
  }
  // Equal values: give the moved one the value just past its neighbour.
  return direction === -1
    ? [{ id: b.id, sortOrder: b.sortOrder + 1 }]
    : [{ id: a.id, sortOrder: a.sortOrder + 1 }];
}

export function sortCategories(items: readonly Category[]): Category[] {
  return [...items].sort((x, y) => x.sortOrder - y.sortOrder || x.slug.localeCompare(y.slug));
}
