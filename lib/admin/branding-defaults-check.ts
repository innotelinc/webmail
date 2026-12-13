/**
 * Boot-time check for branding assets that have to ship in the image.
 *
 * Branding URLs are read from disk per request, so a value naming a file the
 * image does not carry fails at request time (a 500 on the favicon, the login
 * logo or the PWA icon) instead of at build time. The 1.22 release image
 * shipped only the Bulwark art while every default pointed at the Loomix one,
 * which is how that reached production. Refusing to start turns the same
 * mistake into a deployment that fails loudly.
 *
 * Only local `/branding/` paths are checked: remote URLs, admin uploads under
 * `/api/admin/branding/` and empty values do not name a packaged file.
 */

import { existsSync } from 'node:fs';
import path from 'node:path';
import { CONFIG_ENV_MAP } from './types';

/** Paths under public/ that the image carries. Everything else is out of scope. */
const PACKAGED_BRANDING_PREFIX = '/branding/';

export interface MissingBrandingAsset {
  /** Config key whose value names the file, e.g. `faviconUrl`. */
  key: string;
  /** Whether the value came from the built-in default or an env override. */
  source: 'default' | 'env';
  /** Env variable that set the value, when `source` is 'env'. */
  envVar?: string;
  /** The configured URL. */
  url: string;
  /** The path under public/ it resolves to. */
  file: string;
}

function isPackagedBrandingUrl(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith(PACKAGED_BRANDING_PREFIX);
}

/** public/ path a /branding/ URL names, dropping any cache-busting suffix. */
export function packagedBrandingFile(url: string, publicDir: string): string {
  const clean = url.split(/[?#]/)[0];
  return path.join(publicDir, clean.replace(/^\/+/, ''));
}

/**
 * Every branding value naming a `/branding/` path that public/ does not have.
 *
 * `publicDir` and `env` are injectable so the check is testable without
 * touching the real tree or the process environment.
 */
export function missingBrandingAssets(
  options: { publicDir?: string; env?: Record<string, string | undefined> } = {}
): MissingBrandingAsset[] {
  const publicDir = options.publicDir ?? path.join(process.cwd(), 'public');
  const env = options.env ?? process.env;
  const missing: MissingBrandingAsset[] = [];

  for (const [key, entry] of Object.entries(CONFIG_ENV_MAP)) {
    if (isPackagedBrandingUrl(entry.defaultValue)) {
      const file = packagedBrandingFile(entry.defaultValue, publicDir);
      if (!existsSync(file)) {
        missing.push({ key, source: 'default', url: entry.defaultValue, file });
      }
    }

    const override = entry.envVar ? env[entry.envVar] : undefined;
    if (isPackagedBrandingUrl(override)) {
      const file = packagedBrandingFile(override, publicDir);
      if (!existsSync(file)) {
        missing.push({ key, source: 'env', envVar: entry.envVar, url: override, file });
      }
    }
  }

  return missing;
}

/**
 * Stop the boot when a branding value names a file this image does not carry.
 * Deliberately fatal: serving the deployment with broken branding is worse
 * than not serving it, and the error names the values to fix.
 */
export function assertBrandingAssets(
  options: { publicDir?: string; env?: Record<string, string | undefined> } = {}
): void {
  const missing = missingBrandingAssets(options);
  if (missing.length === 0) return;

  const detail = missing
    .map((entry) =>
      entry.source === 'env'
        ? `${entry.key} (${entry.envVar}=${entry.url})`
        : `${entry.key} (default ${entry.url})`
    )
    .join(', ');

  throw new Error(
    `Branding assets missing from public/: ${detail}. ` +
      'This image would serve broken branding (favicon, login logo, PWA icon); refusing to start.'
  );
}
