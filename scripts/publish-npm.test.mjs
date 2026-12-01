import assert from 'node:assert/strict';
import { test } from 'node:test';
import { backoffDelay, isPublished, isRateLimited, publishAll } from './publish-npm.mjs';

const pkgs = ['a', 'b', 'c'].map((n) => ({ name: `@hsworks/${n}`, version: '0.1.0', dir: n }));

function harness(overrides = {}) {
  const waits = [];
  const logs = [];
  const published = [];
  const options = {
    publish: async (pkg) => {
      published.push(pkg.name);
      return { ok: true, output: '' };
    },
    check: async () => false,
    delayMs: 1000,
    backoffBaseMs: 100,
    backoffMaxMs: 1000,
    maxRetries: 3,
    wait: async (ms) => {
      waits.push(ms);
    },
    log: (m) => logs.push(m),
    ...overrides,
  };
  return { options, waits, logs, published };
}

test('detects rate limit output', () => {
  assert.equal(isRateLimited('npm error code E429'), true);
  assert.equal(isRateLimited('429 Too Many Requests - PUT ...'), true);
  assert.equal(isRateLimited('rate limited exceeded'), true);
  assert.equal(isRateLimited('E403 forbidden'), false);
  assert.equal(isRateLimited(''), false);
});

test('backoff doubles and is capped', () => {
  assert.deepEqual([1, 2, 3, 4, 5].map((n) => backoffDelay(n, 100, 500)), [100, 200, 400, 500, 500]);
});

test('skips versions already on npm and never calls publish for them', async () => {
  const h = harness({ check: async (name) => name === '@hsworks/b' });
  const r = await publishAll(pkgs, h.options);
  assert.deepEqual(h.published, ['@hsworks/a', '@hsworks/c']);
  assert.deepEqual(r.skipped, ['@hsworks/b@0.1.0']);
  assert.deepEqual(r.published, ['@hsworks/a@0.1.0', '@hsworks/c@0.1.0']);
});

test('waits between publishes but not before the first or after skips', async () => {
  const h = harness({ check: async (name) => name === '@hsworks/a' });
  await publishAll(pkgs, h.options);
  assert.deepEqual(h.waits, [1000]);
});

test('retries 429 with exponential backoff then succeeds', async () => {
  let calls = 0;
  const h = harness({
    publish: async () => {
      calls += 1;
      return calls <= 2 ? { ok: false, output: 'npm error code E429' } : { ok: true, output: '' };
    },
  });
  const r = await publishAll([pkgs[0]], h.options);
  assert.deepEqual(h.waits, [100, 200]);
  assert.deepEqual(r.published, ['@hsworks/a@0.1.0']);
  assert.deepEqual(r.remaining, []);
});

test('stops and reports remaining packages when 429 persists', async () => {
  const h = harness({ publish: async () => ({ ok: false, output: '429 Too Many Requests' }) });
  const r = await publishAll(pkgs, h.options);
  assert.deepEqual(h.waits, [100, 200, 400]);
  assert.deepEqual(r.remaining, ['@hsworks/a@0.1.0', '@hsworks/b@0.1.0', '@hsworks/c@0.1.0']);
  assert.deepEqual(r.published, []);
});

test('a non-429 failure is recorded and the loop continues', async () => {
  const h = harness({
    publish: async (pkg) =>
      pkg.name === '@hsworks/a' ? { ok: false, output: 'E403 forbidden' } : { ok: true, output: '' },
  });
  const r = await publishAll(pkgs, h.options);
  assert.deepEqual(r.failed, ['@hsworks/a@0.1.0']);
  assert.deepEqual(r.published, ['@hsworks/b@0.1.0', '@hsworks/c@0.1.0']);
});

test('isPublished maps 200, 404 and other statuses', async () => {
  const fetchWith = (status) => async () => ({ status });
  assert.equal(await isPublished('@hsworks/a', '0.1.0', fetchWith(200)), true);
  assert.equal(await isPublished('@hsworks/a', '0.1.0', fetchWith(404)), false);
  await assert.rejects(() => isPublished('@hsworks/a', '0.1.0', fetchWith(503)), /503/);
});

test('encodes the scoped name in the registry URL', async () => {
  let url = '';
  await isPublished('@hsworks/a', '0.1.0', async (u) => {
    url = u;
    return { status: 200 };
  });
  assert.equal(url, 'https://registry.npmjs.org/@hsworks%2fa/0.1.0');
});
