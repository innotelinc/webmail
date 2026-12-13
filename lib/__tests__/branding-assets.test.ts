import { existsSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CONFIG_ENV_MAP } from '@/lib/admin/types';

const PUBLIC_DIR = path.join(process.cwd(), 'public');

/**
 * Branding URLs are read from disk per request, so a default that names a file
 * the image does not carry fails at runtime (500 on the favicon, the login logo
 * and the PWA icon) instead of at build time. The 1.22 release image shipped
 * only the Bulwark set while every default pointed at the Loomix one.
 */
describe('default branding assets', () => {
  const defaults = Object.entries(CONFIG_ENV_MAP)
    .map(([key, entry]) => [key, entry.defaultValue] as const)
    .filter(
      (entry): entry is readonly [string, string] =>
        typeof entry[1] === 'string' && entry[1].startsWith('/branding/')
    );

  it.each(defaults)('%s names a file that ships in public/', (_key, url) => {
    expect(existsSync(path.join(PUBLIC_DIR, url)), `${url} is missing from public/`).toBe(true);
  });

  it('ships the Loomix art the hard-coded defaults use', () => {
    const referenced = [
      'Loomix_Favicon.svg',
      'Loomix_Icon_Color.png',
      'Loomix_Logo_Color.svg',
      'Loomix_Logo_White.svg',
      'Loomix_Logo_with_Lettering_Dark_Color.svg',
      'Loomix_Logo_with_Lettering_White_and_Color.svg',
      'Loomix_Logo_with_Lettering_Dark_and_Color.png',
      'Loomix_Logo_with_Lettering_White_and_Color.png',
    ];
    for (const file of referenced) {
      expect(
        existsSync(path.join(PUBLIC_DIR, 'branding', file)),
        `${file} is missing from public/branding`
      ).toBe(true);
    }
  });
});
