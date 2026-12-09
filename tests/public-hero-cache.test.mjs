import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { warmPublicHeroCache } from '../tools/warm-public-hero-cache.mjs';

const image = Buffer.from('synthetic image');
const filename = `home-wide.${createHash('sha256').update(image).digest('hex').slice(0, 12)}.webp`;
const assetUrl = `https://mrsoftware.dk/assets/hero/editorial/${filename}`;

async function fixture(t) {
  const path = await mkdtemp(join(tmpdir(), 'public-hero-test-'));
  t.after(() => rm(path, { recursive: true, force: true }));
  await Promise.all([
    writeFile(join(path, filename), image),
    writeFile(join(path, filename.replace(/\.webp$/, '.mp4')), 'ignored clip'),
    writeFile(join(path, 'original.png'), 'ignored original'),
  ]);
  return pathToFileURL(path + '/');
}

function cachedResponse(status, body = image, extraHeaders = {}) {
  return new Response(body, {
    headers: {
      'content-type': 'image/webp',
      'content-length': String(body.length),
      'cache-control': 'public, max-age=31536000, immutable',
      'cf-cache-status': status,
      'cf-ray': 'ray-CPH',
      ...extraHeaders,
    },
  });
}

test('requests only versioned public WebP images and proves a MISS became a HIT', async t => {
  const directory = await fixture(t);
  const statuses = ['MISS', 'HIT'];
  const waits = [];
  const result = await warmPublicHeroCache(async (url, options) => {
    assert.equal(url, assetUrl);
    assert.equal(options.method, 'GET');
    assert.equal(options.redirect, 'error');
    assert.equal(options.headers, undefined);
    return cachedResponse(statuses.shift());
  }, { directory, pause: ms => waits.push(ms) });
  assert.deepEqual(result, [{ url: assetUrl, bytes: image.length, cacheStatus: 'HIT', colo: 'CPH', attempts: 2 }]);
  assert.deepEqual(waits, [300]);
  assert.equal(statuses.length, 0);
});

test('rejects private or stale image responses and stops after three misses', async t => {
  const directory = await fixture(t);
  const options = { directory, pause: async () => {} };
  await assert.rejects(warmPublicHeroCache(async () => cachedResponse('HIT', image, { 'cache-control': 'private, no-store' }), options), /not cacheable/);
  await assert.rejects(warmPublicHeroCache(async () => cachedResponse('HIT', Buffer.alloc(image.length)), options), /does not match the release/);
  let requests = 0;
  await assert.rejects(warmPublicHeroCache(async () => {
    requests++;
    return cachedResponse('MISS');
  }, options), /after 3 GETs/);
  assert.equal(requests, 3);
});

test('asks again while a new image is not live at the edge yet, then stops', async t => {
  const directory = await fixture(t);
  const answers = [404, 404, 503, 'MISS', 'HIT'];
  const waits = [];
  const result = await warmPublicHeroCache(async () => {
    const answer = answers.shift();
    return typeof answer === 'number' ? new Response('not here', { status: answer }) : cachedResponse(answer);
  }, { directory, pause: ms => waits.push(ms) });
  assert.deepEqual(result, [{ url: assetUrl, bytes: image.length, cacheStatus: 'HIT', colo: 'CPH', attempts: 5 }]);
  assert.deepEqual(waits, [1000, 2000, 4000, 300]);

  // A file that stays missing stops the release after five GETs.
  let requests = 0;
  await assert.rejects(warmPublicHeroCache(async () => {
    requests++;
    return new Response('not here', { status: 404 });
  }, { directory, pause: async () => {} }), /HTTP 404 after 5 GETs/);
  assert.equal(requests, 5);

  // Any other refusal is not a file that is still on its way: it stops at once.
  requests = 0;
  await assert.rejects(warmPublicHeroCache(async () => {
    requests++;
    return new Response('forbidden', { status: 403 });
  }, { directory, pause: async () => {} }), /HTTP 403 after 1 GETs/);
  assert.equal(requests, 1);
});
