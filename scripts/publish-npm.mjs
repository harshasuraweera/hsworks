#!/usr/bin/env node
// Controlled npm publisher, used by the release workflow instead of `changeset publish`.
//
// - Publishes only package versions that are not on the registry yet, so untouched
//   packages are never re-published.
// - Publishes one package at a time with a delay between publishes.
// - Retries HTTP 429 responses with exponential backoff, and stops early if the limit persists
//   (re-running the workflow continues where it stopped, because published versions are skipped).
// - Keeps provenance enabled.
//
// Usage: node scripts/publish-npm.mjs [--dry-run]
// Env:   PUBLISH_DELAY_MS (default 45000), BACKOFF_BASE_MS (default 60000),
//        BACKOFF_MAX_MS (default 900000), MAX_RETRIES (default 6)

import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

/** True when npm output describes an HTTP 429 / rate limit response. */
export function isRateLimited(output) {
  return /\bE429\b|429 Too Many Requests|rate limit/i.test(output);
}

/** Delay before retry number `attempt` (1-based): base * 2^(attempt-1), capped at `max`. */
export function backoffDelay(attempt, base, max) {
  return Math.min(max, base * 2 ** (attempt - 1));
}

/** The non-private JS packages of the workspace, sorted by name. */
export function listPackages(rootDir = root) {
  const dir = join(rootDir, 'packages', 'js');
  return readdirSync(dir)
    .sort()
    .map((folder) => {
      const pkg = JSON.parse(readFileSync(join(dir, folder, 'package.json'), 'utf8'));
      return { name: pkg.name, version: pkg.version, dir: join(dir, folder), private: pkg.private === true };
    })
    .filter((pkg) => !pkg.private);
}

/** Whether `name@version` is already on the registry. */
export async function isPublished(name, version, fetchImpl = fetch) {
  const url = `https://registry.npmjs.org/${name.replace('/', '%2f')}/${version}`;
  const res = await fetchImpl(url);
  if (res.status === 200) return true;
  if (res.status === 404) return false;
  throw new Error(`registry check for ${name}@${version} returned HTTP ${res.status}`);
}

/**
 * Publish packages one by one. `publish(pkg)` returns `{ ok, output }`.
 * Returns `{ published, failed, skipped, remaining }`; `remaining` is non-empty when the
 * rate limit persisted after all retries.
 */
export async function publishAll(packages, options) {
  const { publish, check, delayMs, backoffBaseMs, backoffMaxMs, maxRetries, wait, log } = options;
  const result = { published: [], failed: [], skipped: [], remaining: [] };
  let first = true;
  for (let i = 0; i < packages.length; i++) {
    const pkg = packages[i];
    if (await check(pkg.name, pkg.version)) {
      result.skipped.push(`${pkg.name}@${pkg.version}`);
      continue;
    }
    if (!first) await wait(delayMs);
    first = false;
    let attempt = 0;
    for (;;) {
      const outcome = await publish(pkg);
      if (outcome.ok) {
        result.published.push(`${pkg.name}@${pkg.version}`);
        log(`published ${pkg.name}@${pkg.version}`);
        break;
      }
      if (!isRateLimited(outcome.output)) {
        result.failed.push(`${pkg.name}@${pkg.version}`);
        log(`failed ${pkg.name}@${pkg.version}\n${outcome.output}`);
        break;
      }
      attempt += 1;
      if (attempt > maxRetries) {
        result.remaining = packages.slice(i).map((p) => `${p.name}@${p.version}`);
        log(`rate limit persisted after ${maxRetries} retries; stopping at ${pkg.name}`);
        return result;
      }
      const delay = backoffDelay(attempt, backoffBaseMs, backoffMaxMs);
      log(`429 for ${pkg.name}; retry ${attempt}/${maxRetries} in ${Math.round(delay / 1000)}s`);
      await wait(delay);
    }
  }
  return result;
}

function npmPublish(pkg) {
  const res = spawnSync('npm', ['publish', '--access', 'public', '--provenance'], {
    cwd: pkg.dir,
    encoding: 'utf8',
    shell: process.platform === 'win32',
  });
  return { ok: res.status === 0, output: `${res.stdout ?? ''}${res.stderr ?? ''}` };
}

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  const num = (name, fallback) => Number(process.env[name] ?? fallback);
  const packages = listPackages();
  const log = (msg) => console.log(msg);

  if (dryRun) {
    for (const pkg of packages) {
      const published = await isPublished(pkg.name, pkg.version);
      log(`${published ? 'skip   ' : 'publish'} ${pkg.name}@${pkg.version}`);
    }
    return 0;
  }

  const result = await publishAll(packages, {
    publish: npmPublish,
    check: isPublished,
    delayMs: num('PUBLISH_DELAY_MS', 45_000),
    backoffBaseMs: num('BACKOFF_BASE_MS', 60_000),
    backoffMaxMs: num('BACKOFF_MAX_MS', 900_000),
    maxRetries: num('MAX_RETRIES', 6),
    wait: (ms) => sleep(ms),
    log,
  });

  log(
    `\npublished ${result.published.length}, skipped ${result.skipped.length} (already on npm), ` +
      `failed ${result.failed.length}, not attempted ${result.remaining.length}`,
  );

  // Create git tags for what was published; the changesets action reads the "New tag:" lines.
  if (result.published.length > 0) {
    spawnSync('npx', ['changeset', 'tag'], { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' });
  }
  return result.failed.length > 0 || result.remaining.length > 0 ? 1 : 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().then(
    (code) => process.exit(code),
    (err) => {
      console.error(err);
      process.exit(1);
    },
  );
}
