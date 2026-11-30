import type { Mirror, MessageTree } from '../types.ts';

export const en = {
  nav: {
    label: 'Main navigation',
    open: 'Open navigation',
    overview: 'Overview',
    patterns: 'Patterns',
    categories: 'Categories & tags',
    media: 'Media library',
    users: 'Users',
    notifications: 'Notifications',
    analytics: 'Analytics',
    advertising: 'Advertising',
    settings: 'Settings',
  },
} satisfies MessageTree;

/** Compile-time parity: `ar` must have exactly the keys of `en`. */
export const ar: Mirror<typeof en> = {
  nav: {
    label: 'التنقل الرئيسي',
    open: 'فتح القائمة',
    overview: 'نظرة عامة',
    patterns: 'الباترونات',
    categories: 'الأقسام والوسوم',
    media: 'مكتبة الوسائط',
    users: 'المستخدمون',
    notifications: 'الإشعارات',
    analytics: 'التحليلات',
    advertising: 'الإعلانات',
    settings: 'الإعدادات',
  },
};
