import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { assets, type AssetEntry } from '@amigurumi/ui';
import { usePreferencesStore } from '../../../stores/preferences.ts';

export type OnboardingStep = 1 | 2 | 3;
export const ONBOARDING_STEPS: readonly OnboardingStep[] = [1, 2, 3];

export interface Circle {
  asset: AssetEntry;
  /** Diameter in px. */
  size: number;
  /** Vertical position as a share of the pastel panel's height. */
  top: number;
  /** Which side of the panel the photograph hangs on (mirrors in RTL). */
  side: 'start' | 'end';
  /** Distance from that side in px. */
  offset: number;
}

export interface StepScene {
  messageKey: 'one' | 'two' | 'three';
  tone: 'soft' | 'apricot' | 'sage';
  cutout: AssetEntry;
  /** Cut-out height as a share of the panel and its distance above the panel's bottom edge (px). */
  cutoutHeight: number;
  cutoutLift: number;
  circles: readonly Circle[];
}

/** Layout of the three onboarding scenes, measured from boards MAR/MEN-02…04 (panel height 520). */
export const SCENES: Record<OnboardingStep, StepScene> = {
  1: {
    messageKey: 'one',
    tone: 'soft',
    cutout: assets.onboarding.a,
    cutoutHeight: 77,
    cutoutLift: 0,
    circles: [
      { asset: assets.photos.rooster, size: 74, top: 18, side: 'start', offset: 24 },
      { asset: assets.photos.annie, size: 62, top: 29, side: 'end', offset: 22 },
      { asset: assets.photos.cars, size: 70, top: 71, side: 'end', offset: 40 },
    ],
  },
  2: {
    messageKey: 'two',
    tone: 'apricot',
    cutout: assets.onboarding.b,
    cutoutHeight: 63,
    cutoutLift: 48,
    circles: [
      { asset: assets.photos.chick, size: 66, top: 23, side: 'start', offset: 26 },
      { asset: assets.photos.basketBunny, size: 76, top: 18, side: 'end', offset: 24 },
      { asset: assets.photos.basketLamb, size: 62, top: 75, side: 'start', offset: 34 },
    ],
  },
  3: {
    messageKey: 'three',
    tone: 'sage',
    cutout: assets.onboarding.c,
    cutoutHeight: 69,
    cutoutLift: 40,
    circles: [
      { asset: assets.photos.cars, size: 72, top: 20, side: 'end', offset: 28 },
      { asset: assets.photos.dollHat, size: 64, top: 32, side: 'start', offset: 22 },
      { asset: assets.photos.annie, size: 70, top: 75, side: 'start', offset: 44 },
    ],
  },
};

/** Current onboarding step (from the route) and the ways out of it. Leaving always marks onboarding as seen. */
export function useOnboarding() {
  const route = useRoute();
  const router = useRouter();
  const preferences = usePreferencesStore();

  const step = computed<OnboardingStep>(() => {
    const value = Number(route.params.step);
    return value === 2 || value === 3 ? value : 1;
  });
  const scene = computed(() => SCENES[step.value]);
  const isLast = computed(() => step.value === ONBOARDING_STEPS.length);

  async function next(): Promise<void> {
    if (step.value < 3) await router.push(`/onboarding/${step.value + 1}`);
  }
  async function leaveTo(path: string): Promise<void> {
    preferences.markOnboardingSeen();
    await router.replace(path);
  }
  const skip = () => leaveTo('/tabs/home');
  const toLogin = () => leaveTo('/auth/login');
  const toRegister = () => leaveTo('/auth/register');

  function switchLanguage(): void {
    preferences.setLocale(preferences.locale === 'ar' ? 'en' : 'ar');
  }

  return { step, scene, isLast, next, skip, toLogin, toRegister, switchLanguage };
}
