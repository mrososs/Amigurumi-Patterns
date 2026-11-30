/**
 * Plain-text transactional emails in English and Arabic. Plain text on purpose: no tracking pixels, no remote images,
 * nothing to render wrongly in right-to-left clients. The one-time link is the only variable part.
 */
export type EmailLocale = 'ar' | 'en';
export type EmailKind = 'verify-email' | 'reset-password' | 'admin-invite';

interface Template {
  subject: string;
  body: (link: string) => string;
}

const TEMPLATES: Record<EmailKind, Record<EmailLocale, Template>> = {
  'verify-email': {
    en: {
      subject: 'Verify your email',
      body: (link) =>
        `Welcome to Amigurumi Patterns.\n\nOpen this link on your phone to verify your email address:\n${link}\n\nThe link works for 24 hours. If you did not create an account, you can ignore this message.`,
    },
    ar: {
      subject: 'تأكيد بريدك الإلكتروني',
      body: (link) =>
        `مرحباً بك في تطبيق باترنات الأميجورومي.\n\nافتحي هذا الرابط على هاتفك لتأكيد بريدك الإلكتروني:\n${link}\n\nالرابط صالح لمدة ٢٤ ساعة. إذا لم تنشئي حساباً فيمكنك تجاهل هذه الرسالة.`,
    },
  },
  'reset-password': {
    en: {
      subject: 'Reset your password',
      body: (link) =>
        `We received a request to reset your password.\n\nUse this link within 30 minutes:\n${link}\n\nIf you did not ask for this, ignore this message. Your password stays unchanged.`,
    },
    ar: {
      subject: 'إعادة تعيين كلمة المرور',
      body: (link) =>
        `وصلنا طلب لإعادة تعيين كلمة المرور.\n\nاستخدمي هذا الرابط خلال ٣٠ دقيقة:\n${link}\n\nإذا لم تطلبي ذلك فتجاهلي هذه الرسالة وستبقى كلمة المرور كما هي.`,
    },
  },
  'admin-invite': {
    en: {
      subject: 'You have been invited to the dashboard',
      body: (link) =>
        `You were invited to manage Amigurumi Patterns.\n\nSet your password here:\n${link}`,
    },
    ar: {
      subject: 'دعوة للانضمام إلى لوحة التحكم',
      body: (link) =>
        `تمت دعوتك لإدارة تطبيق باترنات الأميجورومي.\n\nعيّني كلمة المرور من هنا:\n${link}`,
    },
  },
};

export function renderEmail(
  kind: EmailKind,
  locale: EmailLocale,
  link: string,
): { subject: string; body: string } {
  const template = TEMPLATES[kind][locale];
  return { subject: template.subject, body: template.body(link) };
}

/** Text of the reminder push (never contains the reader's own reminder title: it stays inside the app). */
export const REMINDER_PUSH: Record<EmailLocale, { title: string; body: string }> = {
  en: { title: 'Time to crochet', body: 'Your crochet reminder is due.' },
  ar: { title: 'حان وقت الكروشيه', body: 'حان موعد تذكيرك بالكروشيه.' },
};

export const asLocale = (value: unknown): EmailLocale => (value === 'ar' ? 'ar' : 'en');
