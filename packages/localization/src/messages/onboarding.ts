import type { Mirror, MessageTree } from '../types.ts';

export const en = {
  splash: {
    tagline: 'Read, listen and keep your favourite patterns',
    loading: 'Loading the app',
  },
  stepAria: 'Step {current} of {total}',
  skip: 'Skip',
  next: 'Next',
  haveAccount: 'I have an account',
  getStarted: 'Get started',
  switchLanguage: 'Switch language to {language}',
  steps: {
    one: {
      title: 'Discover patterns worth making',
      body: 'Browse animals, dolls, baskets and keychains, all photographed by makers, with new patterns every week.',
    },
    two: {
      title: 'Read it, or let it read to you',
      body: 'The full article, one calm scroll. Switch on the voice reader and keep your hands on the yarn.',
      voiceLabel: 'Voice reader',
    },
    three: {
      title: 'Save it. Make it yours.',
      body: 'Bookmark patterns, highlight a line and pin a sticky note. Your notes never change the original.',
      stickyNote: 'Use the smaller hook for the ears',
    },
  },
} satisfies MessageTree;

/** Compile-time parity: `ar` must have exactly the keys of `en`. */
export const ar: Mirror<typeof en> = {
  splash: {
    tagline: 'اقرئي واستمعي واحفظي باتروناتك المفضلة',
    loading: 'جارٍ تحميل التطبيق',
  },
  stepAria: 'الخطوة {current} من {total}',
  skip: 'تخطي',
  next: 'التالي',
  haveAccount: 'لدي حساب',
  getStarted: 'ابدئي الآن',
  switchLanguage: 'تبديل اللغة إلى {language}',
  steps: {
    one: {
      title: 'اكتشفي باترونات تستحق الصنع',
      body: 'تصفحي الحيوانات والدمى والسلات والميداليات بصور حقيقية من صانعات، مع باترونات جديدة كل أسبوع.',
    },
    two: {
      title: 'اقرئيه أو دعيه يقرأ لك',
      body: 'المقال كاملاً في تمرير هادئ واحد. شغّلي القارئ الصوتي وأبقي يديك على الخيط.',
      voiceLabel: 'القارئ الصوتي',
    },
    three: {
      title: 'احفظيه واجعليه لك',
      body: 'احفظي الباترون، ظلّلي سطراً، وألصقي ملاحظتك. ملاحظاتك لا تغيّر المقال الأصلي أبداً.',
      stickyNote: 'استخدمي سنارة أصغر للأذنين',
    },
  },
};
