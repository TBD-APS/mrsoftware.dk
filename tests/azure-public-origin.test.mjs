import assert from 'node:assert/strict';
import { once } from 'node:events';
import { access, mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import test from 'node:test';
import { createAzurePublicOrigin } from '../tools/azure-public-origin.mjs';
import { packageAzurePublic } from '../tools/package-azure-public.mjs';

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
  assert.match(await (await get('/robots.txt')).text(), /Disallow: \//);
  assert.match(await (await get('/sitemap.xml')).text(), /https:\/\/mrsoftware\.dk\/da\//);
  assert.match((await get('/pricing/shippy/')).headers.get('location'), /^https:\/\/demos\.mrsoftware\.dk\/pricing\/\?product=shippy/);
  assert.equal((await get('/da/contact/?pakke=workslip-core')).status, 200);
  for (const path of ['/.local/private-dashboard.json', '/_development/graphs.js', '/backoffice/', '/dashboard/', '/commercial/', '/worker.mjs', '/api/elevenlabs/webhook']) {
    assert.equal((await get(path)).status, 404, path);
  }
  assert.equal((await get('/contact/', { method: 'POST' })).status, 405);
});
