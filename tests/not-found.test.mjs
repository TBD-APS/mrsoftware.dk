import assert from 'node:assert/strict';
import { copyFile, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { unstable_getMiniflareWorkerOptions } from 'wrangler';
import { createDashboardHandler } from '../dashboard/handler.mjs';

const origin = 'https://mrsoftware.dk';
const page = '<!DOCTYPE html><title>Page not found</title><meta name="robots" content="noindex">';
const icon = Buffer.from([0, 0, 1, 0, 1]);

function assets(files) {
  return {
    fetch: async request => {
      const path = new URL(request.url).pathname;
      if (!Object.hasOwn(files, path)) return new Response('Not found', { status: 404 });
      return new Response(files[path], { headers: { 'Content-Type': path.endsWith('.html') ? 'text/html; charset=utf-8' : 'image/x-icon' } });
    },
  };
}

const handle = createDashboardHandler({ files: {}, verifyAccess: () => assert.fail('A missing public page must not ask for Access') });

function request(path, { method = 'GET', accept = 'text/html', files = { '/404.html': page, '/favicon.ico': icon } } = {}) {
  return handle(new Request(origin + path, { method, headers: accept ? { Accept: accept } : {} }), { ASSETS: assets(files) });
}

test('an unknown address returns the styled page with status 404 and noindex', async () => {
  const response = await request('/does-not-exist');
  assert.equal(response.status, 404);
  assert.equal(response.headers.get('X-Robots-Tag'), 'noindex');
  assert.equal(response.headers.get('Content-Type'), 'text/html; charset=utf-8');
  assert.match(await response.text(), /Page not found/);
  const head = await request('/does-not-exist/', { method: 'HEAD' });
  assert.equal(head.status, 404);
  assert.equal(await head.text(), '');
  assert.equal(head.headers.get('X-Robots-Tag'), 'noindex');
});

test('a missing file keeps its own 404 and the icon is served', async () => {
  const script = await request('/missing.js', { accept: '*/*' });
  assert.equal(script.status, 404);
  assert.equal(await script.text(), 'Not found');
  assert.equal(script.headers.get('X-Robots-Tag'), null);
  const data = await request('/api/unknown', { accept: 'application/json' });
  assert.equal(data.status, 404);
  assert.equal(await data.text(), 'Not found');
  const iconResponse = await request('/favicon.ico', { accept: '*/*' });
  assert.equal(iconResponse.status, 200);
  assert.equal(Buffer.from(await iconResponse.arrayBuffer()).subarray(0, 4).toString('hex'), '00000100');
});

test('the checked-in 404 page and icon match the worker contract', async () => {
  const html = await readFile(new URL('../404.html', import.meta.url), 'utf8');
  assert.match(html, /name="robots" content="noindex"/);
  assert.match(html, /href="\/"/);
  assert.match(html, /href="\/#solutions"/);
  const catalogue = await readFile(new URL('../data/links.json', import.meta.url), 'utf8');
  assert.equal(catalogue.includes('/404'), false);
  const wrangler = await readFile(new URL('../wrangler.jsonc', import.meta.url), 'utf8');
  assert.match(wrangler, /"not_found_handling": "404-page"/);
  const file = await readFile(new URL('../favicon.ico', import.meta.url));
  assert.equal(file.subarray(0, 4).toString('hex'), '00000100');
  assert.ok(file.length > 16);
});

test('unknown Danish addresses recover in Danish with the same status and noindex boundary', async () => {
  const files = { '/404.html': page, '/da/404.html': '<!doctype html><html lang="da"><h1>Siden findes ikke</h1></html>' };
  const response = await request('/da/ukendt/', { files });
  assert.equal(response.status, 404);
  assert.equal(response.headers.get('X-Robots-Tag'), 'noindex');
  assert.match(await response.text(), /lang="da"/);
  const head = await request('/da/ukendt/', { method: 'HEAD', files });
  assert.equal(head.status, 404);
  assert.equal(await head.text(), '');
});

test('the production worker receives localized 404 pages from the actual asset runtime', async t => {
  const root = await mkdtemp(join(tmpdir(), 'site-not-found-'));
  let runtime;
  t.after(async () => {
    try { await runtime?.dispose(); }
    finally { await rm(root, { recursive: true, force: true }); }
  });
  await mkdir(join(root, 'da'));
  await Promise.all(['404.html', 'da/404.html'].map(file => copyFile(new URL('../' + file, import.meta.url), join(root, file))));
  const { workerOptions: { assets, compatibilityDate } } = unstable_getMiniflareWorkerOptions(fileURLToPath(new URL('../wrangler.jsonc', import.meta.url)));
  const { outputFiles: [{ text }] } = await build({
    stdin: {
      contents: `import { createDashboardHandler } from './dashboard/handler.mjs';
        export default { fetch: createDashboardHandler({ files: {}, verifyAccess: () => { throw Error('Public route must not check Access'); } }) };`,
      resolveDir: fileURLToPath(new URL('../', import.meta.url)),
    },
    bundle: true, format: 'esm', write: false,
  });
  runtime = new Miniflare(convertV4MiniflareOptions({
    rootPath: root,
    compatibilityDate,
    assets: { ...assets, directory: root },
    modules: true,
    script: text,
  }));

  for (const [prefix, lang] of [['', 'en'], ['/da', 'da']]) {
    const url = origin + prefix + '/unknown-contact-route/';
    const response = await runtime.dispatchFetch(url, { headers: { Accept: 'text/html' }, redirect: 'manual' });
    assert.equal(response.status, 404);
    assert.equal(response.headers.get('x-robots-tag'), 'noindex');
    const html = await response.text();
    assert.ok(html.includes(`<html lang="${lang}"`));
    assert.ok(html.includes(`href="${prefix}/contact/#customer-support"`));
    const head = await runtime.dispatchFetch(url, { method: 'HEAD', headers: { Accept: 'text/html' }, redirect: 'manual' });
    assert.equal(head.status, 404);
    assert.equal(await head.text(), '');
  }
});
