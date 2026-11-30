export type LocaleCode = 'ar' | 'en';

export interface MessageTree {
  [key: string]: string | MessageTree;
}

/** Same keys as `T`, string leaves. Used so a missing Arabic key is a compile error. */
export type Mirror<T> = { [K in keyof T]: T[K] extends string ? string : Mirror<T[K]> };
