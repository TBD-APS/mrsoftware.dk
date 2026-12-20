import assert from 'node:assert/strict';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { unstable_getMiniflareWorkerOptions } from 'wrangler';

test('The deployment asset rules serve public data and exclude private sources, docs and QA', async t => {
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
  const incidentAsset = await readFile(new URL('../data/public-incidents.json', import.meta.url), 'utf8');
  const excluded = {
    'tools/.status-incidents/approved.json': '{"marker":"excluded incident input"}',
    'tests/.fixtures/status-incidents.mjs': 'export const marker = "excluded incident fixture";',
    'boney-packages.json': '{"marker":"excluded package list"}',
    'delivery.json': '{"marker":"excluded report"}',
    'data/my-delivery.json': '{"marker":"excluded personal report"}',
    'dashboard/delivery.html': 'excluded private dashboard',
    'docs/check.md': 'excluded docs',
    'docs/superpowers/plans/check.md': 'excluded nested docs',
    'docs/qa/check.png': 'excluded screenshot',
    'qa/check.html': 'excluded QA',
    'qa/check.png': 'excluded QA screenshot',
    'tradey-legal/src/index.js': 'excluded worker source',
    'tradey-legal/wrangler.jsonc': 'excluded worker config',
    'cms/room-browser/index.html': '<html data-room-cms-bundle="text-v1">excluded room editor</html>',
  };
  const files = {
    'index.html': '<h1>Public homepage</h1>',
    '404.html': '<h1>Not found</h1>',
    'data/links.json': '{"public":true}',
    'data/public-incidents.json': incidentAsset,
    ...excluded,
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
  const incidents = await get('/data/public-incidents.json');
  assert.equal(incidents.status, 200);
  assert.equal(await incidents.text(), incidentAsset);

  for (const [file, body] of Object.entries(excluded)) {
    const response = await get('/' + file);
    assert.equal(response.status, 404, file);
    assert.ok(!(await response.text()).includes(body), file);
  }
});
