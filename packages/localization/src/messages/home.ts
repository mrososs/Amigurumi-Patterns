import type { Mirror, MessageTree } from '../types.ts';

/**
 * Home feed plus the small strings shared by every pattern list (`home.shared.*`):
 * pattern cards, the advertisement slot and the offline hint.
 */
export const en = {
  brand: 'Amigurumi World',
  notifications: 'Notifications',
  unreadDot: 'You have unread notifications',
  searchPlaceholder: 'Search patterns, characters, tags',
  weekly: { eyebrow: 'Pattern of the week', cta: 'Read pattern' },
  continue: 'Continue reading',
  progressLabel: 'Reading progress',
  latest: 'Latest patterns',
  featured: 'Featured',
  popular: 'Popular',
  categories: 'Categories',
  all: 'See all',
  empty: {
    title: 'No patterns yet',
    body: 'New patterns appear here every week. Pull down to check again.',
  },
  shared: {
    minRead: '{n} min read',
    save: 'Save pattern',
    saved: 'Remove from saved',
    signInToSave: 'Sign in to save patterns',
    saveFailed: 'Could not update your saved patterns.',
    offline: 'You are offline. Some things may be out of date.',
    coverMissing: 'Cover photo not available',
    ad: {
      label: 'Advertisement',
      prototype: 'Prototype placeholder · no real ads yet',
      native: 'Native placement',
      banner: 'Banner placement',
    },
  },
} satisfies MessageTree;

/** Compile-time parity: `ar` must have exactly the keys of `en`. */
export const ar: Mirror<typeof en> = {
  brand: 'أميجرومي',
  notifications: 'الإشعارات',
  unreadDot: 'لديك إشعارات غير مقروءة',
  searchPlaceholder: 'ابحثي عن باترون أو شخصية',
  weekly: { eyebrow: 'باترون الأسبوع', cta: 'اقرئي الباترون' },
  continue: 'تابعي القراءة',
  progressLabel: 'تقدم القراءة',
  latest: 'أحدث الباترونات',
  featured: 'مختارات',
  popular: 'الأكثر قراءة',
  categories: 'الأقسام',
  all: 'الكل',
  empty: {
    title: 'لا توجد باترونات بعد',
    body: 'تظهر الباترونات الجديدة هنا كل أسبوع. اسحبي للأسفل للتحديث.',
  },
  shared: {
    minRead: '{n} د قراءة',
    save: 'حفظ الباترون',
    saved: 'إزالة من المحفوظات',
    signInToSave: 'سجّلي الدخول لحفظ الباترونات',
    saveFailed: 'تعذّر تحديث المحفوظات.',
    offline: 'أنتِ غير متصلة بالإنترنت. قد تكون بعض المعلومات قديمة.',
    coverMissing: 'صورة الغلاف غير متاحة',
    ad: {
      label: 'إعلان',
      prototype: 'موضع تجريبي · لا إعلانات حقيقية بعد',
      native: 'موضع إعلان أصلي',
      banner: 'موضع إعلان شريطي',
    },
  },
};
