import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { test } from 'node:test';
import { createDashboardHandler } from '../dashboard/handler.mjs';
import { verifyTestAccess } from './ux/sign-in-fixture.mjs';

const directory = new URL('../assets/hero/editorial/', import.meta.url);

test('editorial media is fingerprinted and stays within the poster and film budgets', async () => {
  for (const name of await readdir(directory)) {
    const bytes = await readFile(new URL(name, directory));
    const fingerprint = createHash('sha256').update(bytes).digest('hex').slice(0, 12);
    assert.match(name, new RegExp(`^[a-z-]+\\.${fingerprint}\\.(?:webp|mp4)$`));
    const highQualityHomeMap = name.startsWith('home-map');
    if (name.endsWith('.mp4')) {
      assert.equal(bytes.toString('ascii', 4, 8), 'ftyp', name);
      const compact = name.includes('-compact.');
      assert.ok(bytes.length <= (highQualityHomeMap && !compact ? 4_000_000 : 450_000), name);
    } else {
      assert.equal(bytes.toString('ascii', 8, 12), 'WEBP', name);
      const budget = highQualityHomeMap
        ? (name.includes('-compact.') ? 48_000 : 240_000)
        : (name.includes('-compact.') ? 45_000 : 75_000);
      assert.ok(bytes.length <= budget, name);
    }
  }
});

test('editorial hero posters and byte-range videos use immutable caching', async () => {
  const handle = createDashboardHandler({ verifyAccess: verifyTestAccess });
  const names = await readdir(directory);
  for (const extension of ['webp', 'mp4']) {
    const name = names.find(file => file.startsWith('workslip') && file.endsWith(`.${extension}`));
    const bytes = await readFile(new URL(name, directory));
    const contentType = extension === 'mp4' ? 'video/mp4' : 'image/webp';
    const headers = { 'Content-Type': contentType, ETag: '"asset-hash"' };
    const requestHeaders = extension === 'mp4' ? { Range: 'bytes=0-1' } : {};
    const path = `https://mrsoftware.dk/assets/hero/editorial/${name}`;
    const result = await handle(new Request(path, { headers: requestHeaders }), {
      ASSETS: { fetch: async () => new Response(bytes, { headers }) },
    });
    assert.equal(result.headers.get('Cache-Control'), 'public, max-age=31536000, immutable');
    assert.equal(result.headers.get('Content-Type'), contentType);
    assert.equal(result.headers.get('ETag'), '"asset-hash"');
    if (extension === 'mp4') {
      assert.equal(result.status, 206);
      assert.equal(result.headers.get('Accept-Ranges'), 'bytes');
      assert.equal(result.headers.get('Content-Range'), `bytes 0-1/${bytes.length}`);
      assert.deepEqual(Buffer.from(await result.arrayBuffer()), bytes.subarray(0, 2));
    } else {
      assert.equal(result.status, 200);
    }
  }
});
