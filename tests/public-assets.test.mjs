import assert from 'node:assert/strict';
import { copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { unstable_getMiniflareWorkerOptions } from 'wrangler';

test('The deployment asset rules exclude docs and QA while preserving public links', async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'public-asset-boundary-'));
  let runtime;
  t.after(async () => {
    try { await runtime?.dispose(); }
    finally { await rm(root, { recursive: true, force: true }); }
  });

  // Use the actual production config and upload exclusions with disposable marker files,
  // rather than copying the worktree, operator snapshots, or private evidence into the test.
  const { workerOptions: { assets, compatibilityDate } } = unstable_getMiniflareWorkerOptions(
    fileURLToPath(new URL('../wrangler.jsonc', import.meta.url))
  );
  await copyFile(new URL('../.assetsignore', import.meta.url), path.join(root, '.assetsignore'));
  const files = {
    'index.html': '<h1>Public homepage</h1>',
    '404.html': '<h1>Not found</h1>',
    'data/links.json': '{"public":true}',
    'docs/check.md': 'must not be published',
    'docs/superpowers/plans/check.md': 'must not be published',
    'docs/qa/check.png': 'must not be published',
    'qa/check.html': 'must not be published',
    'qa/check.png': 'must not be published',
    'tradey-legal/src/index.js': 'must not be published',
    'tradey-legal/wrangler.jsonc': 'must not be published',
  };
  for (const [relative, body] of Object.entries(files)) {
    const target = path.join(root, relative);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, body);
  }

  runtime = new Miniflare(convertV4MiniflareOptions({
    rootPath: root,
    compatibilityDate,
    assets: { ...assets, directory: root },
    modules: true,
    script: `export default { fetch(request, env) { return env[${JSON.stringify(assets.binding)}].fetch(request); } };`,
  }));
  const get = pathname => runtime.dispatchFetch('https://mrsoftware.dk' + pathname, { redirect: 'manual' });
  const home = await get('/');
  assert.equal(home.status, 200);
  assert.match(await home.text(), /Public homepage/);
  const links = await get('/data/links.json');
  assert.equal(links.status, 200);
  assert.deepEqual(await links.json(), { public: true });

  for (const file of Object.keys(files).filter(name => /^(docs|qa|tradey-legal)\//.test(name))) {
    const response = await get('/' + file);
    assert.equal(response.status, 404, file);
    assert.doesNotMatch(await response.text(), /must not be published/);
  }
});
