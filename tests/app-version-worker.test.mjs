import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';

test('the actual bundled production entrypoint serves release identity and reads the daily snapshot', async t => {
  // Only the private input is replaced. Bundle the actual entrypoint and its real
  // handlers without reading or writing an operator snapshot in the worktree.
  const result = await build({
    entryPoints: [fileURLToPath(new URL('../worker.mjs', import.meta.url))],
    bundle: true, format: 'esm', platform: 'browser', write: false,
    plugins: [{ name: 'synthetic-private-input', setup(builder) {
      builder.onResolve({ filter: /private-dashboard\.json$/ }, () => ({ path: 'snapshot', namespace: 'synthetic' }));
      builder.onLoad({ filter: /.*/, namespace: 'synthetic' }, () => ({ contents: JSON.stringify({ kind: 'private-snapshot', files: {} }), loader: 'json' }));
    } }],
  });
  const identity = { version: '1.0.0', revision: 'a'.repeat(40) };
  const checkedAt = new Date().toISOString();
  const publicApps = {
    website: { status: 'released', version: '1.0.0', publishedAt: checkedAt },
    boney: { status: 'unreleased' },
    shippy: { status: 'unavailable' },
  };
  const apps = { ...publicApps, greeny: { status: 'unreleased' }, guessy: { status: 'unreleased' } };
  const calls = [];
  let redirect = false;
  const runtime = new Miniflare(convertV4MiniflareOptions({
    modules: true, script: result.outputFiles[0].text, compatibilityDate: '2026-09-02',
    bindings: { APP_VERSION: identity.version, APP_REVISION: identity.revision },
    outboundService: request => {
      calls.push(request.url);
      return redirect
        ? new Response(null, { status: 302, headers: { Location: 'https://invalid.example/' } })
        : Response.json({ schemaVersion: 1, checkedAt, apps });
    },
  }));
  t.after(() => runtime.dispose());
  const response = await runtime.dispatchFetch('https://mrsoftware.dk/api/version');
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.deepEqual(await response.json(), identity);
  assert.equal((await runtime.dispatchFetch('https://mrsoftware.dk/api/version', { method: 'POST' })).status, 405);
  assert.equal((await runtime.dispatchFetch('https://mrsoftware.dk/api/app-versions', { method: 'POST' })).status, 405);
  const feed = await runtime.dispatchFetch('https://mrsoftware.dk/api/app-versions');
  assert.equal(feed.status, 200);
  assert.deepEqual(await feed.json(), { schemaVersion: 1, checkedAt, stale: false, apps: publicApps });
  redirect = true;
  assert.equal((await runtime.dispatchFetch('https://mrsoftware.dk/api/app-versions')).status, 503);
  assert.deepEqual(calls, Array(2).fill('https://raw.githubusercontent.com/TBD-APS/mrsoftware.dk/app-version-snapshot/app-versions.json'));
});
