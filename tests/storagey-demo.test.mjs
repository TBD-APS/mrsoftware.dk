import { strict as assert } from 'node:assert';
import test from 'node:test';
import { productionCommercial } from './helpers/production-commercial.mjs';
import { storageyHost, withStorageyDemo } from '../commercial/server/storagey-demo.mjs';

test('Storagey requests use only the exact compiled assets and leave other hosts to the existing Worker', async () => {
  const calls = [];
  const other = [];
  const env = {
    DEMO_HOST: 'demos.mrsoftware.dk', BACKOFFICE_HOST: 'backoffice.mrsoftware.dk',
    get DB() { throw Error('Storagey must not access D1'); },
    ASSETS: { fetch(request) {
      calls.push([request.method, new URL(request.url).pathname, [...request.headers]]);
      return new Response(request.method === 'HEAD' ? null : 'Eksempeldata', {
        headers: { 'Content-Type': 'text/html', 'Set-Cookie': 'test=fixture', 'Access-Control-Allow-Origin': '*' },
      });
    } },
  };
  const worker = withStorageyDemo(request => { other.push(new URL(request.url).pathname); return new Response(null, { status: 418 }); });
  const send = (host, path, method = 'GET') => worker(new Request(`https://${host}${path}`, {
    method, headers: { Cookie: 'fixture=sample', Authorization: 'Bearer fixture', Referer: 'https://example.invalid' },
  }), env);
  const main = await send(storageyHost, '/');
  assert.equal(main.status, 200);
  assert.equal(await main.text(), 'Eksempeldata');
  assert.match(main.headers.get('Content-Security-Policy'), /connect-src 'none'.*form-action 'none'/);
  assert.equal(main.headers.get('Set-Cookie'), null);
  assert.equal(main.headers.get('Access-Control-Allow-Origin'), null);
  assert.equal((await send(storageyHost, '/', 'HEAD')).body, null);
  for (const path of ['/api/enquiries', '/mcp', '/auth/sign-in', '/backoffice/', '/pricing/', '/_astro/private.js', '/storagey/demo.mjs/../private.js', '/?address=example.test'])
    assert.equal((await send(storageyHost, path)).status, 404);
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']) assert.equal((await send(storageyHost, '/', method)).status, 405);
  assert.equal((await send(env.DEMO_HOST, '/storagey')).headers.get('Location'), '/storagey/');
  assert.equal((await send(env.DEMO_HOST, '/storagey/')).status, 200);
  assert.equal((await send(env.DEMO_HOST, '/%73toragey/')).status, 404);
  assert.equal((await send(env.BACKOFFICE_HOST, '/storagey/')).status, 404);
  assert.equal((await send(env.BACKOFFICE_HOST, '/backoffice/')).status, 418);
  assert.equal((await send(env.DEMO_HOST, '/pricing/')).status, 418);
  assert.deepEqual(other, ['/backoffice/', '/pricing/']);
  assert.deepEqual(calls, [['GET', '/storagey/', []], ['HEAD', '/storagey/', []], ['GET', '/storagey/', []]]);
});

test('bundled commercial Worker serves anonymous Storagey with zero outbound calls', async t => {
  const outbound = [];
  const { request, introspections } = await productionCommercial(t, { outbound(req) {
    outbound.push(req.url);
    throw Error('Public Storagey must not call external services');
  } });
  const get = (route, options) => request(route, { host: storageyHost, ...options });
  const response = await get('/');
  assert.equal(response.status, 200);
  assert.match(response.headers.get('Content-Security-Policy'), /connect-src 'none'/);
  const html = await response.text();
  assert.match(html, /Eksempeldata/);
  assert.match(html, /W-WRP-014/);
  assert.match(html, /data-suggested="true">28 stk\./);
  for (const path of ['/storagey/demo.css', '/storagey/demo.mjs', '/storagey/favicon.svg']) assert.equal((await get(path)).status, 200, path);
  for (const path of ['/backoffice/', '/api/backoffice/leads', '/api/enquiries', '/.webmcp/bridge.js', '/auth/sign-in', '/_astro/unknown.js']) assert.equal((await get(path)).status, 404, path);
  assert.equal((await get('/', { method: 'POST' })).status, 405);
  assert.equal((await request('/storagey/')).status, 200);
  assert.equal((await request('/storagey/', { host: 'backoffice.mrsoftware.dk' })).status, 404);
  assert.equal((await request('/api/backoffice/leads', { host: 'backoffice.mrsoftware.dk' })).status, 401);
  assert.deepEqual(outbound, []);
  assert.deepEqual(introspections, []);
});
