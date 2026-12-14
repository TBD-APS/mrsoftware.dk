import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { securityHeaders, withSecurityHeaders } from '../security-headers.mjs';

const page = () => new Response('<h1>Public page</h1>', { status: 200, headers: { 'Content-Type': 'text/html' } });

test('a public page leaves with every security header', async () => {
  const response = await withSecurityHeaders(page)(new Request('https://mrsoftware.dk/'), {}, {});
  assert.equal(response.status, 200);
  assert.equal(await response.text(), '<h1>Public page</h1>');
  assert.equal(response.headers.get('Content-Type'), 'text/html');
  for (const [name, value] of Object.entries(securityHeaders)) assert.equal(response.headers.get(name), value, name);
  assert.match(response.headers.get('Strict-Transport-Security'), /max-age=31536000/);
  assert.match(response.headers.get('Content-Security-Policy'), /frame-ancestors 'self'/);
  assert.match(response.headers.get('Content-Security-Policy'), /object-src 'none'/);
});

test('a header an inner handler set is kept', async () => {
  const inner = () => new Response('private', { headers: { 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer' } });
  const response = await withSecurityHeaders(inner)(new Request('https://dashboard.mrsoftware.dk/'), {}, {});
  assert.equal(response.headers.get('X-Frame-Options'), 'DENY');
  assert.equal(response.headers.get('Referrer-Policy'), 'no-referrer');
  assert.equal(response.headers.get('X-Content-Type-Options'), 'nosniff');
});

test('redirects and error pages get the headers too', async () => {
  const redirect = await withSecurityHeaders(() => Response.redirect('https://mrsoftware.dk/da/', 301))(new Request('https://mrsoftware.dk/da'), {}, {});
  assert.equal(redirect.status, 301);
  assert.equal(redirect.headers.get('Location'), 'https://mrsoftware.dk/da/');
  assert.equal(redirect.headers.get('Strict-Transport-Security'), securityHeaders['Strict-Transport-Security']);
  const missing = await withSecurityHeaders(() => new Response('Not found', { status: 404, statusText: 'Not Found' }))(new Request('https://mrsoftware.dk/x/'), {}, {});
  assert.equal(missing.status, 404);
  assert.equal(missing.statusText, 'Not Found');
  assert.equal(missing.headers.get('X-Frame-Options'), 'SAMEORIGIN');
});

test('the bundled production entrypoint sends the headers on its outermost response', async t => {
  const result = await build({
    entryPoints: [fileURLToPath(new URL('../worker.mjs', import.meta.url))],
    bundle: true, format: 'esm', platform: 'browser', write: false,
    plugins: [{ name: 'synthetic-private-input', setup(builder) {
      builder.onResolve({ filter: /private-dashboard\.json$/ }, () => ({ path: 'snapshot', namespace: 'synthetic' }));
      builder.onLoad({ filter: /.*/, namespace: 'synthetic' }, () => ({ contents: JSON.stringify({ kind: 'private-snapshot', files: {} }), loader: 'json' }));
    } }],
  });
  const runtime = new Miniflare(convertV4MiniflareOptions({
    modules: true, script: result.outputFiles[0].text, compatibilityDate: '2026-09-02',
    bindings: { APP_VERSION: '1.0.0', APP_REVISION: 'a'.repeat(40) },
  }));
  t.after(() => runtime.dispose());
  for (const path of ['/api/version', '/pricing/']) {
    const response = await runtime.dispatchFetch('https://mrsoftware.dk' + path, { redirect: 'manual' });
    for (const [name, value] of Object.entries(securityHeaders)) assert.equal(response.headers.get(name), value, `${path} ${name}`);
  }
});
