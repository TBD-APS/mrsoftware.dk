import assert from 'node:assert/strict';
import { once } from 'node:events';
import { access, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import test from 'node:test';
import { createAzurePublicOrigin } from '../tools/azure-public-origin.mjs';
import { packageAzurePublic, publicFiles, publicTrees } from '../tools/package-azure-public.mjs';

const SHIPPY_PRICING = 'https://demos.mrsoftware.dk/pricing/?product=shippy';

test('a native public candidate serves both homepages without private state or Worker calls', async t => {
  const temp = await mkdtemp(join(tmpdir(), 'public-azure-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const bundle = join(temp, 'bundle');
  assert.ok(await packageAzurePublic(bundle) > 100);
  for (const name of ['dashboard', 'backoffice', 'commercial', 'worker.mjs', 'data/locales', '.local']) {
    await assert.rejects(access(join(bundle, name)), { code: 'ENOENT' });
  }
  const server = createAzurePublicOrigin(bundle);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const get = (path, options) => fetch(origin + path, { redirect: 'manual', ...options });
  assert.deepEqual(await (await get('/health')).json(), { status: 'ok', site: 'mrsoftware', mode: 'azure-public-candidate' });
  for (const [path, lang] of [['/', 'en'], ['/da/', 'da']]) {
    const home = await get(path);
    assert.equal(home.status, 200);
    assert.match(home.headers.get('x-robots-tag'), /noindex/);
    const html = await home.text();
    assert.match(html, new RegExp('<html lang="' + lang + '"'));
    const featured = html.match(/aria-labelledby="featured-products-heading"[\s\S]+?<\/nav>/)?.[0] ?? '';
    const platform = html.match(/aria-labelledby="platform-products-heading"[\s\S]+?<\/section>/)?.[0] ?? '';
    for (const product of ['Tradey', 'Shippy', 'Producey', 'Roady']) {
      assert.match(featured, new RegExp('>' + product + '<'));
      assert.equal((await get((lang === 'da' ? '/da' : '') + '/products/' + product.toLowerCase() + '/')).status, 200);
    }
    for (const product of ['Chatty', 'Markety', 'Authy', 'Filey']) assert.match(platform, new RegExp('>' + product + '<'));
    assert.doesNotMatch(featured + platform, /stripe|buy now|køb nu/i);
  }
  assert.equal((await get('/css/site.css')).headers.get('content-type'), 'text/css; charset=utf-8');
  assert.equal((await get('/da/', { method: 'HEAD' })).status, 200);
  assert.equal(await (await get('/robots.txt')).text(), 'User-agent: *\nDisallow: /\n');
  assert.match(await (await get('/sitemap.xml')).text(), /https:\/\/mrsoftware\.dk\/da\//);
  assert.equal((await get('/pricing/shippy/')).headers.get('location'), SHIPPY_PRICING);
  assert.equal((await get('/da/contact/?pakke=workslip-core')).status, 200);
  for (const [legacy, canonical] of [
    ['/privacy', '/privacy-policy/'], ['/security', '/sikkerhed-og-dataprivatliv/'],
  ]) {
    for (const [suffix, method] of [['', 'GET'], ['/', 'HEAD']]) {
      const alias = await get(legacy + suffix + '?source=legacy', { method });
      assert.equal(alias.status, 301);
      assert.equal(alias.headers.get('location'), 'https://mrsoftware.dk' + canonical + '?source=legacy');
    }
    const page = await get(canonical);
    assert.equal(page.status, 200);
    assert.match(await page.text(), new RegExp('rel="canonical" href="https://mrsoftware[.]dk' + canonical + '"'));
    assert.equal((await get(legacy + '/', { method: 'POST' })).status, 405);
    assert.equal((await get(legacy + '-unknown/')).status, 404);
  }
  for (const path of ['/.local/private-dashboard.json', '/_development/graphs.js', '/backoffice/', '/dashboard/', '/commercial/', '/worker.mjs', '/api/elevenlabs/webhook']) {
    assert.equal((await get(path)).status, 404, path);
  }
  assert.equal((await get('/contact/', { method: 'POST' })).status, 405);
  // fetch() normalizes a backslash to a slash, so send the raw path.
  const raw = path => new Promise((resolve, reject) => {
    request(origin + '/', { path }, response => { response.resume(); resolve(response.statusCode); }).on('error', reject).end();
  });
  for (const path of ['/\\admin/x', '/\\api/elevenlabs/webhook', '/css\\site.css']) assert.equal(await raw(path), 400, path);
});

test('a failed package run removes its partial bundle so a retry can start again', async t => {
  const temp = await mkdtemp(join(tmpdir(), 'public-azure-fail-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const source = join(temp, 'source');
  await mkdir(join(source, 'assets'), { recursive: true });
  await writeFile(join(source, 'assets', 'logo.svg'), '<svg/>');
  const bundle = join(temp, 'bundle');
  await assert.rejects(packageAzurePublic(bundle, source), { code: 'ENOENT' });
  await assert.rejects(access(bundle), { code: 'ENOENT' });
  await assert.rejects(packageAzurePublic(bundle, source), { code: 'ENOENT' });
});

test('public files with an uppercase extension are packaged and served with their type', async t => {
  const temp = await mkdtemp(join(tmpdir(), 'public-azure-case-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const source = join(temp, 'source');
  for (const tree of publicTrees) await mkdir(join(source, tree), { recursive: true });
  for (const file of publicFiles) {
    await mkdir(join(source, file, '..'), { recursive: true });
    await writeFile(join(source, file), '{}');
  }
  await writeFile(join(source, 'assets', 'Overview.HTML'), '<p>Overview</p>');
  const bundle = join(temp, 'bundle');
  await packageAzurePublic(bundle, source);
  await access(join(bundle, 'assets', 'Overview.HTML'));
  const server = createAzurePublicOrigin(bundle);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const response = await fetch('http://127.0.0.1:' + server.address().port + '/assets/Overview.HTML');
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'text/html; charset=utf-8');
});

test('minimum public website has only supported routes, without auth, CMS or the old commercial host', async t => {
  const temp = await mkdtemp(join(tmpdir(), 'public-azure-minimum-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const bundle = join(temp, 'bundle');
  await packageAzurePublic(bundle, undefined, { profile: 'minimum' });
  for (const dir of ['backoffice', 'dashboard', 'commercial', 'demo', 'js']) {
    await assert.rejects(access(join(bundle, dir)), { code: 'ENOENT' });
  }
  const revision = 'a'.repeat(40);
  const server = createAzurePublicOrigin(bundle, { profile: 'minimum', indexPublic: true, revision });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port;
  const get = (path, opts = {}) => fetch(base + path, { redirect: 'manual', ...opts });
  const raw = (path, host) => new Promise((resolve, reject) => {
    request(base + path, { headers: { Host: host } }, res => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', chunk => body += chunk);
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
    }).on('error', reject).end();
  });
  assert.deepEqual(await (await get('/health')).json(), {
    status: 'ok', site: 'mrsoftware', mode: 'azure-public-minimum', revision,
  });
  for (const [path, lang] of [['/', 'en'], ['/da/', 'da']]) {
    const page = await get(path);
    assert.equal(page.status, 200);
    assert.match(page.headers.get('x-robots-tag'), /noindex/);
    const html = await page.text();
    assert.match(html, new RegExp('<html lang="' + lang + '"'));
    assert.match(html, /mailto:wp@mrsoftware\.dk/);
    assert.doesNotMatch(html, /demos\.mrsoftware|<script|<form|<video|<iframe|stripe|backoffice\.mrsoftware/i);
    assert.match(html, /Tradey[\s\S]+Producey[\s\S]+Shippy[\s\S]+Roady/);
    assert.doesNotMatch(html, /<\/li>\\n/);
    const security = 'sikkerhed-og-dataprivatliv/';
    const securityRedirect = await get(path + 'security?source=legacy');
    assert.equal(securityRedirect.status, 301);
    assert.equal(securityRedirect.headers.get('location'), 'https://mrsoftware.dk' + path + security + '?source=legacy');
    for (const slug of ['privacy-policy/', 'terms-of-service/', 'data-deletion/', security]) {
      const legal = await get(path + slug);
      assert.equal(legal.status, 200, path + slug);
      const html = await legal.text();
      assert.match(html, /<main id="main">/);
      if (slug === 'terms-of-service/' || slug === 'data-deletion/') assert.match(html, /· foodtrader ·/);
      if (slug === security) assert.match(html, /id="security"/);
      for (const [, href] of html.matchAll(/<a\b[^>]*\bhref="(\/[^"]*)"/g)) {
        const response = await get(href);
        assert.ok(response.status === 200 || (response.status === 307 && response.headers.get('location') === path + '#contact'), href);
      }
    }
  }
  assert.equal((await get('/da/pricing/shippy/')).headers.get('location'), '/da/#pricing');
  assert.equal((await get('/contact/', { method: 'HEAD' })).headers.get('location'), '/#contact');
  assert.equal((await get('/contact/', { method: 'POST' })).status, 405);
  for (const path of ['/demo/', '/demos/', '/backoffice/', '/dashboard/', '/api/version', '/js/book-demo.js']) {
    const response = await get(path);
    assert.equal(response.status, 404, path);
    assert.match(response.headers.get('content-security-policy'), /frame-ancestors 'self'/);
  }
  assert.match((await raw('/robots.txt', 'wrong.example')).body, /Disallow: \//);
  assert.match((await raw('/robots.txt', 'mrsoftware.dk')).body, /Sitemap: https:\/\/mrsoftware\.dk\/sitemap.xml/);
  for (const host of ['mrsoftware.dk:443', 'MRSOFTWARE.DK:8080']) {
    assert.match((await raw('/robots.txt', host)).body, /Sitemap:/);
    assert.equal((await raw('/', host)).headers['x-robots-tag'], undefined);
  }
  for (const host of ['www.mrsoftware.dk:443', 'mrsoftware.dk.evil.example:443', 'mrsoftware.dk:invalid']) {
    assert.match((await raw('/robots.txt', host)).body, /Disallow: \//);
    assert.match((await raw('/', host)).headers['x-robots-tag'], /noindex/);
  }
  const canonical = await raw('/', 'mrsoftware.dk');
  assert.equal(canonical.headers['x-robots-tag'], undefined);
  assert.equal(canonical.headers['strict-transport-security'], 'max-age=31536000');
  assert.equal((await raw('/contact/', 'mrsoftware.dk')).headers['x-frame-options'], 'SAMEORIGIN');
  assert.match(await (await get('/sitemap.xml')).text(), /https:\/\/mrsoftware\.dk\/da\//);
});
