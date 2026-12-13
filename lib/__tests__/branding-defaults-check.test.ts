import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  assertBrandingAssets,
  missingBrandingAssets,
  packagedBrandingFile,
} from '@/lib/admin/branding-defaults-check';

let root: string;

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'bw-branding-boot-'));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

/** A public/ tree holding only the files named. */
function publicDirWith(...files: string[]): string {
  const publicDir = path.join(root, 'public');
  mkdirSync(path.join(publicDir, 'branding'), { recursive: true });
  for (const file of files) {
    writeFileSync(path.join(publicDir, 'branding', file), 'x');
  }
  return publicDir;
}

describe('branding defaults at boot', () => {
  it('passes for the tree this repository ships', () => {
    // An empty env keeps a developer's own FAVICON_URL out of the result.
    expect(missingBrandingAssets({ env: {} })).toEqual([]);
  });

  it('reports a default whose file the image does not carry', () => {
    const publicDir = publicDirWith();

    const missing = missingBrandingAssets({ publicDir, env: {} });

    expect(missing).toContainEqual(
      expect.objectContaining({ key: 'faviconUrl', source: 'default', url: '/branding/Loomix_Favicon.svg' })
    );
    expect(missing.map((entry) => entry.key)).toEqual(
      expect.arrayContaining(['faviconUrl', 'loginLogoLightUrl', 'loginLogoDarkUrl'])
    );
  });

  it('reports an env override whose file the image does not carry', () => {
    const publicDir = publicDirWith('Loomix_Favicon.svg');

    const missing = missingBrandingAssets({
      publicDir,
      env: { PWA_ICON_URL: '/branding/Loomix_Icon_Color.png' },
    });

    expect(missing).toContainEqual(
      expect.objectContaining({
        key: 'pwaIconUrl',
        source: 'env',
        envVar: 'PWA_ICON_URL',
        url: '/branding/Loomix_Icon_Color.png',
      })
    );
  });

  it('accepts an env override whose file is present, query string and all', () => {
    const publicDir = publicDirWith('Loomix_Favicon.svg', 'Loomix_Icon_Color.png');
    const env = {
      FAVICON_URL: '/branding/Loomix_Favicon.svg?v=2',
      PWA_ICON_URL: '/branding/Loomix_Icon_Color.png',
    };

    const missing = missingBrandingAssets({ publicDir, env }).filter((entry) => entry.source === 'env');

    expect(missing).toEqual([]);
  });

  it('ignores values that do not name a packaged file', () => {
    const publicDir = publicDirWith();
    const env = {
      FAVICON_URL: 'https://cdn.example/logo.svg',
      PWA_ICON_URL: '/api/admin/branding/uploaded.png',
      NOTIFICATION_BADGE_URL: '',
      APP_LOGO_LIGHT_URL: '/somewhere/else.svg',
    };

    const missing = missingBrandingAssets({ publicDir, env }).filter((entry) => entry.source === 'env');

    expect(missing).toEqual([]);
  });

  it('stops the boot with the offending values named', () => {
    const publicDir = publicDirWith('Loomix_Favicon.svg');

    expect(() => assertBrandingAssets({ publicDir, env: {} })).toThrow(
      /Branding assets missing from public\/: .*loginLogoLightUrl/
    );
  });

  it('resolves a /branding/ URL inside public/', () => {
    expect(packagedBrandingFile('/branding/a.png?x=1', '/app/public')).toBe(
      path.join('/app/public', 'branding', 'a.png')
    );
  });
});
