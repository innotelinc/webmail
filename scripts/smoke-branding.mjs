#!/usr/bin/env node
/**
 * Post-deploy smoke for the branding a running deployment serves.
 *
 * A release image can pass every build and unit test and still serve broken
 * branding, because branding URLs are read from disk per request: the 1.22
 * image shipped only the Bulwark art while every default pointed at the Loomix
 * one, so the favicon, the login logo and the PWA icon 500ed on the live host.
 * Run this against the host right after a deploy.
 *
 *   node scripts/smoke-branding.mjs https://mail.example.com [https://...]
 *
 * Exits 0 when every check passes, 1 when a check fails, 2 on bad usage.
 * Plain fetch and node: built-ins only, so it runs anywhere node does.
 *
 * The mail host also runs a copy at /opt/oasis/scripts/smoke-branding.mjs as a
 * deploy gate: bulwark-update.py runs it after every update and rolls back a
 * release whose branding fails. Copy this file there when the checks change.
 */

const ICON_SIZES = [192, 512];

function abs(host, value) {
  try {
    return new URL(value, host).toString();
  } catch {
    return null;
  }
}

async function probe(url) {
  try {
    const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(15_000) });
    const type = res.headers.get('content-type') ?? '';
    const body = res.ok ? Buffer.from(await res.arrayBuffer()) : Buffer.alloc(0);
    return { ok: res.ok, status: res.status, type, bytes: body.length };
  } catch (error) {
    return { ok: false, status: 0, type: '', bytes: 0, error: error instanceof Error ? error.message : String(error) };
  }
}

async function getJson(url) {
  try {
    const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(15_000) });
    const text = await res.text();
    return { ok: res.ok, status: res.status, data: res.ok ? JSON.parse(text) : null };
  } catch (error) {
    return { ok: false, status: 0, data: null, error: error instanceof Error ? error.message : String(error) };
  }
}

/** One host's checks; returns the failures found. */
async function checkHost(host) {
  const failures = [];
  const pass = (what, detail) => console.log(`  ok   ${what}${detail ? ` — ${detail}` : ''}`);
  const fail = (what, detail) => {
    console.log(`  FAIL ${what}${detail ? ` — ${detail}` : ''}`);
    failures.push(`${host} ${what}${detail ? ` (${detail})` : ''}`);
  };

  const health = await probe(abs(host, '/api/health'));
  health.ok && health.status === 200 ? pass('health', `${health.status}`) : fail('health', `${health.status} ${health.error ?? ''}`.trim());

  const config = await getJson(abs(host, '/api/config'));
  const branding = config.data ?? {};
  if (!config.ok) fail('config', `${config.status}${config.error ? ` ${config.error}` : ''}`);
  else if (!config.data) fail('config', 'not JSON');
  else pass('config', `${config.status}`);

  // Every branding image the deployment points at has to be fetchable.
  for (const key of ['faviconUrl', 'appLogoLightUrl', 'appLogoDarkUrl', 'loginLogoLightUrl', 'loginLogoDarkUrl', 'pwaIconUrl']) {
    const value = branding[key];
    if (typeof value !== 'string' || !value) continue;
    const target = abs(host, value);
    const res = await probe(target);
    if (res.ok && res.type.startsWith('image/') && res.bytes > 0) {
      pass(key, `${res.status} ${res.type} ${res.bytes}B`);
    } else {
      fail(key, `${target} -> ${res.status} ${res.type || res.error || ''}`.trim());
    }
  }

  for (const size of ICON_SIZES) {
    const res = await probe(abs(host, `/api/pwa-icon/${size}`));
    if (res.ok && res.type === 'image/png' && res.bytes > 0) pass(`pwa-icon/${size}`, `${res.bytes}B`);
    else fail(`pwa-icon/${size}`, `${res.status} ${res.type || res.error || ''}`.trim());
  }

  const manifestRes = await getJson(abs(host, '/manifest.webmanifest'));
  if (!manifestRes.ok || !manifestRes.data) {
    fail('manifest', `${manifestRes.status}${manifestRes.error ? ` ${manifestRes.error}` : ''}`);
  } else {
    const icons = Array.isArray(manifestRes.data.icons) ? manifestRes.data.icons : [];
    const unnamed = icons.filter((icon) => typeof icon?.src !== 'string' || !icon.src);
    if (icons.length === 0 || unnamed.length > 0) fail('manifest icons', `${icons.length} icons`);
    else pass('manifest', `${manifestRes.data.name ?? '(unnamed)'}, ${icons.length} icons`);
  }

  const login = await probe(abs(host, '/login'));
  login.ok ? pass('login page', `${login.status}`) : fail('login page', `${login.status}`);

  return failures;
}

const hosts = process.argv.slice(2);
if (hosts.length === 0) {
  console.error('usage: node scripts/smoke-branding.mjs https://host [/more/hosts...]');
  process.exit(2);
}

const failures = [];
for (const host of hosts) {
  console.log(`\n== ${host}`);
  failures.push(...(await checkHost(host)));
}

if (failures.length > 0) {
  console.error(`\n${failures.length} branding check(s) failed:`);
  for (const failure of failures) console.error(` - ${failure}`);
  process.exit(1);
}
console.log(`\nAll branding checks passed for ${hosts.length} host(s).`);
