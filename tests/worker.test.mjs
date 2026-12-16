import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { createDashboardHandler } from '../dashboard/handler.mjs';
import { dashboardCookies, dashboardSite, withDashboardSignIn } from '../dashboard/sign-in.mjs';
import { dashboardClientId, dashboardEnv, introspections, revokeToken, sessionCookie, setAuthyAvailable, testToken, verifyTestAccess } from './ux/sign-in-fixture.mjs';

const files = { 'index.html': '<h1>Private overview</h1>', 'graphs.js': 'private graph', 'data.js': 'private data', 'delivery.json': 'null' };
const handle = createDashboardHandler({ files, verifyAccess: verifyTestAccess });
const assets = { ...dashboardEnv, ASSETS: { fetch: () => new Response('Public homepage') } };
const signedIn = token => token ? { Cookie: sessionCookie(token) } : {};
const request = async (host, path, token, method = 'GET', headers = signedIn(token)) => handle(new Request('https://' + host + path, { method, headers }), assets);
const site = withDashboardSignIn((request, env) => handle(request, env), verifyTestAccess);
const visit = (path, headers = {}, init = {}) => site(new Request('https://dashboard.mrsoftware.dk' + path, { headers, ...init }), assets);
const page = { 'Sec-Fetch-Dest': 'document', Accept: 'text/html' };

test('Private content requires both the dashboard host and a valid Authy sign-in', async () => {
  const valid = await testToken();
  for (const host of ['mrsoftware.dk', 'mrsoftware.rasmusvm6.workers.dev', 'preview-mrsoftware.rasmusvm6.workers.dev']) {
    for (const path of ['/_development/', '/_development/data.js', '/_development/graphs.js', '/_development/errors.html', '/_development/errors.json', '/_development/delivery.json', '/_development/delivery.html']) assert.equal((await request(host, path, valid)).status, 404);
  }
  const parts = valid.split('.');
  parts[2] = (parts[2][0] === 'A' ? 'B' : 'A') + parts[2].slice(1);
  const revoked = await testToken();
  revokeToken(revoked);
  const now = Math.floor(Date.now() / 1000);
  for (const token of [null, 'forged', parts.join('.'), revoked,
    await testToken({ aud: '11111111-2222-4333-8444-555555555555' }), await testToken({ iss: 'https://example.invalid' }),
    await testToken({ iss: 'https://mr-saasy.cloudflareaccess.com' }), await testToken({ exp: 1 }), await testToken({ iat: now + 3600 }),
    await testToken({ sub: 'synthetic-user' }), await testToken({ sub: undefined })]) {
    assert.equal((await request('dashboard.mrsoftware.dk', '/_development/graphs.js', token)).status, 401);
  }
  const deliveryPath = '/_development/delivery.json';
  assert.equal((await request('dashboard.mrsoftware.dk', deliveryPath)).status, 401);
  const report = await request('dashboard.mrsoftware.dk', deliveryPath, valid);
  assert.equal(report.status, 200);
  assert.equal(report.headers.get('Cache-Control'), 'private, no-store');
  assert.match(report.headers.get('Content-Type'), /^application\/json/);
  assert.equal(await report.json(), null);
  // A Cloudflare Access assertion and the backoffice cookie are no longer a dashboard sign-in.
  assert.equal((await request('dashboard.mrsoftware.dk', '/_development/graphs.js', null, 'GET', { 'Cf-Access-Jwt-Assertion': valid })).status, 401);
  assert.equal((await request('dashboard.mrsoftware.dk', '/_development/graphs.js', null, 'GET', { Cookie: `__Host-mr-backoffice=${valid}` })).status, 401);
  const response = await request('dashboard.mrsoftware.dk', '/_development/graphs.js', valid);
  assert.equal(response.status, 200);
  assert.equal(await response.text(), files['graphs.js']);
  assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
  assert.equal(response.headers.get('X-Frame-Options'), 'SAMEORIGIN');
  assert.equal(response.headers.get('Cross-Origin-Resource-Policy'), 'same-origin');
  // Without its Authy client the dashboard signs nobody in.
  assert.equal((await handle(new Request('https://dashboard.mrsoftware.dk/_development/graphs.js', { headers: signedIn(valid) }), {})).status, 401);
});

test('Private routes do not list files, accept writes or expose unknown objects', async () => {
  const valid = await testToken();
  assert.equal((await request('dashboard.mrsoftware.dk', '/_development/__proto__', valid)).status, 404);
  assert.equal((await request('dashboard.mrsoftware.dk', '/_development/data.js', valid, 'POST')).status, 405);
  assert.equal(await (await request('dashboard.mrsoftware.dk', '/_development/data.js', valid, 'HEAD')).text(), '');
  const redirect = await request('dashboard.mrsoftware.dk', '/_development?view=code', valid);
  assert.equal(redirect.status, 308);
  assert.equal(redirect.headers.get('Location'), 'https://dashboard.mrsoftware.dk/_development/?view=code');
});

test('Company pages use the existing public asset binding', async () => {
  assert.equal(await (await request('mrsoftware.dk', '/privacy-policy/')).text(), 'Public homepage');
});

test('The error overview uses the same dashboard read access and private responses', async () => {
  const unauthenticated = await visit('/?development=errors', page);
  assert.equal(unauthenticated.status, 303);
  assert.equal(unauthenticated.headers.get('Location'), '/auth/sign-in?return=%2F%3Fdevelopment%3Derrors');
  assert.equal((await visit('/_development/errors.json')).status, 401);
  const headers = signedIn(await testToken());
  const response = await visit('/_development/errors.json', headers);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
  const data = await response.json();
  assert.equal(data.linear.state, 'missing');
  assert.equal(data.azure.state, 'missing');
  assert.equal((await visit('/_development/errors.json', headers, { method: 'POST' })).status, 405);
  assert.equal(await (await visit('/_development/errors.json', headers, { method: 'HEAD' })).text(), '');
});

test('Every page on the dashboard host needs an Authy sign-in; other hosts are untouched', async () => {
  const before = introspections.length;
  assert.equal(await (await site(new Request('https://mrsoftware.dk/'), assets)).text(), 'Public homepage');
  assert.equal(introspections.length, before, 'The public site never asks Authy');

  // A page load goes to sign-in and comes back to the same address.
  for (const headers of [page, { Accept: 'text/html,application/xhtml+xml' }]) {
    const response = await visit('/?development=tradey', headers);
    assert.equal(response.status, 303);
    assert.equal(response.headers.get('Location'), '/auth/sign-in?return=%2F%3Fdevelopment%3Dtradey');
    assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
  }
  // Frames, scripts and other requests get 401, so a redirect never lands inside a frame.
  for (const [path, headers] of [['/_development/', { 'Sec-Fetch-Dest': 'iframe', Accept: 'text/html' }], ['/css/site.css', { 'Sec-Fetch-Dest': 'style' }], ['/robots.txt', {}]]) {
    const response = await visit(path, headers);
    assert.equal(response.status, 401, path);
    assert.equal(await response.text(), 'Dashboard sign-in required. Reload the dashboard to sign in.');
    assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
  }
  const valid = await testToken();
  assert.equal(await (await visit('/', { ...page, Cookie: sessionCookie(valid) })).text(), 'Public homepage');
  // The host gate and the private view share one introspection per request.
  const counted = introspections.length;
  const frame = await visit('/_development/graphs.js', { Cookie: sessionCookie(valid) });
  assert.equal(await frame.text(), files['graphs.js']);
  assert.equal(introspections.length, counted + 1);

  const other = await testToken({ aud: '11111111-2222-4333-8444-555555555555' });
  assert.equal((await visit('/', { ...page, Cookie: sessionCookie(other) })).status, 303, 'A backoffice sign-in does not open the dashboard');
  assert.equal((await site(new Request('https://dashboard.mrsoftware.dk/', { headers: page }), {})).status, 503, 'No client ID, no dashboard');
  setAuthyAvailable(false);
  try { assert.equal((await visit('/', { ...page, Cookie: sessionCookie(await testToken()) })).status, 503); }
  finally { setAuthyAvailable(true); }
});

test('Dashboard sign-in runs PKCE with its own Authy client and cookies', async () => {
  const response = await visit('/auth/sign-in?return=%2F%3Fdevelopment%3Dtradey', page);
  assert.equal(response.status, 303);
  const target = new URL(response.headers.get('Location'));
  assert.equal(target.origin + target.pathname, 'https://authy.example.test/authorize');
  assert.equal(target.searchParams.get('client_id'), dashboardClientId);
  assert.equal(target.searchParams.get('redirect_uri'), 'https://dashboard.mrsoftware.dk/auth/callback');
  assert.equal(target.searchParams.get('code_challenge_method'), 'S256');
  assert.match(response.headers.get('Set-Cookie'), new RegExp(`^${dashboardCookies.login}=[^;]+; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=600$`));

  for (const [value, expected] of [['/?development=tradey', '/?development=tradey'], ['/auth/sign-out', '/'], ['//evil.example/', '/'], ['https://evil.example/', '/'], ['/_development/', '/_development/']]) {
    assert.equal(dashboardSite.safeReturn(value), expected, value);
  }

  const signOut = await visit('/auth/sign-out', { Origin: 'https://dashboard.mrsoftware.dk' }, { method: 'POST' });
  assert.equal(signOut.status, 303);
  const logout = new URL(signOut.headers.get('Location'));
  assert.equal(logout.origin + logout.pathname, 'https://authy.example.test/logout');
  assert.equal(logout.searchParams.get('client_id'), dashboardClientId);
  assert.equal(logout.searchParams.get('post_logout_redirect_uri'), 'https://dashboard.mrsoftware.dk/auth/callback');
  const cleared = signOut.headers.getSetCookie().map(value => value.split('=')[0]).sort();
  assert.deepEqual(cleared, Object.values(dashboardCookies).sort());
  assert.equal((await visit('/auth/sign-out', { Origin: 'https://attacker.example' }, { method: 'POST' })).status, 403);
  const signedOut = await visit('/auth/signed-out', page);
  assert.equal(signedOut.status, 200);
  assert.match(await signedOut.text(), /You have left the dashboard and Authy\./);
});

test('Cacheable hero filenames identify the exact encoded bytes', async () => {
  const directory = new URL('../assets/hero/', import.meta.url);
  const illustrations = (await readdir(directory)).filter(name => name.endsWith('.svg'));
  assert.equal(illustrations.length, 1);
  for (const name of illustrations) {
    const bytes = await readFile(new URL(name, directory));
    const fingerprint = createHash('sha256').update(bytes).digest('hex').slice(0, 12);
    assert.equal(name, 'workflow-vector.' + fingerprint + '.svg', 'Changing illustration bytes requires a new cache key');
    assert.ok(gzipSync(bytes).length < 20_000, 'The vector illustration stays below 20 KB compressed');
    assert.doesNotMatch(bytes.toString(), /<(?:image|script)\b/i, 'The illustration contains vector paths without embedded bitmaps or scripts');
  }
});

test('Responsive hero photographs have content-addressed filenames and small transfer sizes', async () => {
  const directory = new URL('../assets/hero/', import.meta.url);
  const photos = (await readdir(directory)).filter(name => /\.(?:avif|webp)$/.test(name));
  assert.equal(photos.length, 6, 'Provide three responsive widths in AVIF and WebP');
  for (const format of ['avif', 'webp']) for (const width of [632, 790, 1264]) {
    const name = photos.find(name => name.startsWith('workflow-photo.' + width + '.') && name.endsWith('.' + format));
    assert.ok(name, `Missing ${format} photograph width ${width}`);
    const bytes = await readFile(new URL(name, directory));
    const fingerprint = createHash('sha256').update(bytes).digest('hex').slice(0, 12);
    assert.equal(name, `workflow-photo.${width}.${fingerprint}.${format}`, 'Changing photo bytes requires a new cache key');
    if (format === 'webp') {
      assert.equal(bytes.toString('ascii', 0, 4), 'RIFF');
      assert.equal(bytes.toString('ascii', 8, 12), 'WEBP');
    } else {
      assert.equal(bytes.toString('ascii', 4, 8), 'ftyp');
      assert.ok(bytes.subarray(8, 32).includes(Buffer.from('avif')));
    }
    const budget = format === 'avif' ? (width <= 790 ? 30_000 : 60_000) : (width <= 790 ? 40_000 : 100_000);
    assert.ok(bytes.length < budget, 'Keep each responsive photo within its transfer budget');
  }
});

test('Homepage heading fonts keep content-addressed cache keys and a combined 100 KB budget', async () => {
  const directory = new URL('../assets/fonts/', import.meta.url);
  const fonts = (await readdir(directory)).filter(name => name.startsWith('newsreader-home.'));
  assert.equal(fonts.length, 2);
  let total = 0;
  for (const style of ['normal', 'italic']) {
    const name = fonts.find(name => name.startsWith(`newsreader-home.${style}.`));
    assert.ok(name);
    const bytes = await readFile(new URL(name, directory));
    const fingerprint = createHash('sha256').update(bytes).digest('hex').slice(0, 12);
    assert.equal(name, `newsreader-home.${style}.${fingerprint}.woff2`);
    assert.equal(bytes.toString('ascii', 0, 4), 'wOF2');
    total += bytes.length;
  }
  assert.ok(total < 40_000, 'The photographic hero must not compete with the display heading fonts');
});

for (const [pathname, contentType] of [
  ['/assets/hero/workflow-vector.012345abcdef.svg', 'image/svg+xml'],
  ['/assets/hero/workflow-photo.632.012345abcdef.webp', 'image/webp'],
  ['/assets/hero/workflow-photo.790.012345abcdef.webp', 'image/webp'],
  ['/assets/hero/workflow-photo.1264.012345abcdef.webp', 'image/webp'],
  ['/assets/hero/workflow-photo.632.012345abcdef.avif', 'image/avif'],
  ['/assets/hero/workflow-photo.790.012345abcdef.avif', 'image/avif'],
  ['/assets/hero/workflow-photo.1264.012345abcdef.avif', 'image/avif'],
  ['/assets/fonts/newsreader-home.normal.012345abcdef.woff2', 'font/woff2'],
  ['/assets/fonts/newsreader-home.italic.012345abcdef.woff2', 'font/woff2'],
]) test('Fingerprinted hero assets preserve validators and one-year caching: ' + pathname, async () => {
  for (const [method, status] of [['GET', 200], ['HEAD', 200], ['GET', 206], ['GET', 304]]) {
    const response = await handle(new Request('https://mrsoftware.dk' + pathname, { method }), {
      ASSETS: { fetch: () => new Response(method === 'HEAD' || status === 304 ? null : 'image bytes', {
        status, headers: { 'Content-Type': contentType, ETag: '"asset-hash"', 'CF-Cache-Status': 'HIT', 'Cache-Control': 'public, max-age=0, must-revalidate' },
      }) },
    });
    assert.equal(response.status, status);
    assert.equal(response.headers.get('Cache-Control'), 'public, max-age=31536000, immutable');
    assert.equal(response.headers.get('ETag'), '"asset-hash"');
    assert.equal(response.headers.get('CF-Cache-Status'), 'HIT');
    assert.equal(response.headers.get('Content-Type'), contentType);
    assert.equal(await response.text(), method === 'HEAD' || status === 304 ? '' : 'image bytes');
  }
});

test('Hero cache policy excludes failures, writes, mutable assets and HTML', async () => {
  for (const [pathname, method, status] of [
    ['/assets/hero/workflow-vector.012345abcdef.svg', 'GET', 404],
    ['/assets/hero/workflow-vector.012345abcdef.svg', 'GET', 500],
    ['/assets/hero/workflow-vector.012345abcdef.svg', 'POST', 200],
    ['/assets/hero/workflow-vector.svg', 'GET', 200],
    ['/assets/hero/workflow-photo.632.012345abcdef.webp', 'GET', 404],
    ['/assets/hero/workflow-photo.1264.012345abcdef.webp', 'GET', 500],
    ['/assets/hero/workflow-photo.632.012345abcdef.webp', 'POST', 200],
    ['/assets/hero/workflow-photo.632.webp', 'GET', 200],
    ['/assets/hero/workflow-photo.900.012345abcdef.webp', 'GET', 200],
    ['/assets/hero/workflow-photo.790.012345abcdef.avif', 'GET', 404],
    ['/assets/hero/workflow-photo.790.012345abcdef.avif', 'POST', 200],
    ['/assets/hero/workflow-photo.790.avif', 'GET', 200],
    ['/assets/fonts/newsreader-home.normal.012345abcdef.woff2', 'GET', 500],
    ['/assets/fonts/newsreader-home.normal.woff2', 'GET', 200],
    ['/assets/fonts/newsreader.woff2', 'GET', 200],
    ['/assets/images/brand/mr-mark.svg', 'GET', 200],
    ['/', 'GET', 200],
  ]) {
    const response = await handle(new Request('https://mrsoftware.dk' + pathname, { method }), {
      ASSETS: { fetch: () => new Response('unchanged', { status, headers: { 'Cache-Control': 'no-cache' } }) },
    });
    assert.equal(response.status, status);
    assert.equal(response.headers.get('Cache-Control'), 'no-cache', pathname + ' ' + method + ' ' + status);
  }
});
