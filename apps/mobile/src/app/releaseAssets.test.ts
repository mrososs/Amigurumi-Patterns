import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { assets } from '@amigurumi/ui';
import { RELEASE_FOLDERS, RELEASE_PHOTOS } from './releaseAssets.ts';

const srcRoot = resolve(import.meta.dirname, '..');

function productionSources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return productionSources(path);
    return /\.(vue|ts)$/.test(name) && !/\.test\.ts$/.test(name) && !path.includes('testing')
      ? [path]
      : [];
  });
}

/** Every `assets.<group>.<name>` the production code of the app renders. */
function usedAssets(): { group: string; name: string }[] {
  const found = new Map<string, { group: string; name: string }>();
  for (const file of productionSources(srcRoot)) {
    for (const m of readFileSync(file, 'utf8').matchAll(
      /assets\.(photos|brand|onboarding)\.(\w+)/g,
    )) {
      found.set(`${m[1]}.${m[2]}`, { group: m[1] ?? '', name: m[2] ?? '' });
    }
  }
  return [...found.values()];
}

describe('release build assets', () => {
  it('ships every design photograph and brand file the app code renders', () => {
    const registry = assets as unknown as Record<string, Record<string, { src: string }>>;
    const used = usedAssets();
    expect(used.length).toBeGreaterThan(5); // the scan itself works

    const missing: string[] = [];
    for (const { group, name } of used) {
      const src = registry[group]?.[name]?.src;
      if (!src) {
        missing.push(`${group}.${name} is not in the asset registry`);
        continue;
      }
      const [, folder, ...rest] = src.split('/');
      const file = rest.join('/');
      const listed =
        folder === 'photos'
          ? RELEASE_PHOTOS.includes(file)
          : RELEASE_FOLDERS.includes(folder ?? '');
      if (!listed) missing.push(`${src} (assets.${group}.${name})`);
    }
    expect(missing, 'used by the app but not copied into the APK').toEqual([]);
  });

  it('never lists the blocked (watermarked) photograph', () => {
    expect(RELEASE_PHOTOS.some((f) => /blocked|watermark/i.test(f))).toBe(false);
  });
});
