import assert from 'node:assert/strict';
import { once } from 'node:events';
import { request as httpRequest } from 'node:http';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { authyIssuer } from '../commercial/server/identity.mjs';
import { dashboardCookies, dashboardHost } from '../dashboard/sign-in.mjs';
import { createAzureDashboardHandler, createAzureDashboardServer, loadDashboardSite } from '../tools/azure-dashboard-origin.mjs';
import { dashboardEnv, revokeToken, sessionCookie, setAuthyAvailable, testAuthy, testSubject, testToken } from './ux/sign-in-fixture.mjs';
import { data, graphs } from './ux/snapshot-fixture.mjs';

const origin = 'https://' + dashboardHost;
const snapshot = { data, graphs, delivery: null, errors: null };
const site = await loadDashboardSite(fileURLToPath(new URL('../', import.meta.url)));
const doc = { Accept: 'text/html', 'Sec-Fetch-Dest': 'document' };

function dashboard(options = {}) {
  let reads = 0;
  const readSnapshot = options.readSnapshot ?? (async () => snapshot);
  const handle = createAzureDashboardHandler({
    site, env: dashboardEnv, authy: testAuthy, log: () => {}, ...options,
    readSnapshot: async () => { reads += 1; return readSnapshot(); },
  });
  return {
    reads: () => reads,
    open: (path, { headers, method, host = origin } = {}) => handle(new Request(host + path, { method, headers })),
  };
}
const signedIn = async (headers = {}) => ({ Cookie: sessionCookie(await testToken()), ...headers });

test('no other hostname serves the dashboard, even with a valid session', async () => {
  const { open, reads } = dashboard();
  for (const host of ['https://mrsoftware.dk', 'https://ca-mrsoftware-dashboard-prod.example.swedencentral.azurecontainerapps.io', 'https://dashboard.mrsoftware.dk.example.test', 'http://dashboard.mrsoftware.dk']) {
    for (const path of ['/', '/_development/data.js', '/auth/sign-in']) {
      const response = await open(path, { host, headers: await signedIn({ ...doc, 'X-Forwarded-Host': dashboardHost }) });
      assert.equal(response.status, 404, host + path);
      assert.equal(response.headers.get('X-Robots-Tag'), 'noindex, nofollow, noarchive');
    }
  }
  assert.equal(reads(), 0);
});

test('nobody reads anything before signing in, and the snapshot is not fetched for them', async () => {
  const { open, reads } = dashboard();
  const page = await open('/?development=tradey', { headers: doc });
  assert.equal(page.status, 303);
  assert.equal(page.headers.get('Location'), '/auth/sign-in?return=%2F%3Fdevelopment%3Dtradey');
  for (const path of ['/_development/', '/_development/data.js', '/_development/errors.json', '/js/development-overview.js', '/robots.txt']) {
    assert.equal((await open(path, { headers: { 'Sec-Fetch-Dest': 'iframe' } })).status, 401, path);
  }
  const revoked = await testToken();
  revokeToken(revoked);
  assert.equal((await open('/_development/data.js', { headers: { Cookie: sessionCookie(revoked) } })).status, 401);
  assert.equal(reads(), 0);
});

test('a missing client ID and an Authy outage both close the dashboard', async t => {
  const unset = dashboard({ env: {} });
  assert.equal((await unset.open('/', { headers: await signedIn(doc) })).status, 503);
  const { open, reads } = dashboard();
  const headers = await signedIn(doc);
  setAuthyAvailable(false);
  t.after(() => setAuthyAvailable(true));
  assert.equal((await open('/', { headers })).status, 503);
  assert.equal((await open('/_development/data.js', { headers })).status, 503);
  assert.equal(reads(), 0);
});

test('a signed-in person gets the overview page and every view with the private snapshot', async () => {
  const { open } = dashboard();
  const headers = await signedIn();
  const home = await open('/?development=errors', { headers });
  assert.equal(home.status, 200);
  assert.equal(home.headers.get('Cache-Control'), 'private, no-store');
  assert.match(home.headers.get('Content-Security-Policy'), /frame-ancestors 'none'/);
  const html = await home.text();
  for (const address of [...html.matchAll(/(?:href|src)="(\/[^"]+)"/g)].map(match => match[1]).filter(path => !path.startsWith('/auth/'))) {
    assert.equal((await open(address, { headers })).status, 200, address);
  }
  for (const [path, type] of [['', 'text/html'], ['errors.html', 'text/html'], ['delivery.html', 'text/html'], ['app.js', 'text/javascript'], ['styles.css', 'text/css'], ['errors.json', 'application/json'], ['delivery.json', 'application/json']]) {
    const response = await open('/_development/' + path, { headers });
    assert.equal(response.status, 200, path);
    assert.ok(response.headers.get('Content-Type').startsWith(type), path);
    assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
  }
  assert.equal(await (await open('/_development/data.js', { headers })).text(), 'window.MR_SOFTWARE_DATA = ' + JSON.stringify(data) + ';');
  assert.equal(await (await open('/_development/graphs.js', { headers })).text(), 'window.MR_SOFTWARE_GRAPHS = ' + JSON.stringify(graphs) + ';');
});

test('only the packaged pages can be read, and only read', async () => {
  const { open } = dashboard();
  const headers = await signedIn();
  for (const path of ['/index.html', '/dashboard/handler.mjs', '/dashboard/home.html', '/_development/handler.mjs', '/_development/home.html', '/.local/private-dashboard.json', '/css/%2e%2e/package.json', '/products/tradey/', '/robots.txt', '/sitemap.xml']) {
    assert.equal((await open(path, { headers })).status, 404, path);
  }
  for (const path of ['/', '/css/site.css', '/_development/']) assert.equal((await open(path, { headers, method: 'POST' })).status, 405, path);
  const head = await open('/', { headers, method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
});

test('without a snapshot the views say so and show no numbers', async () => {
  const { open } = dashboard({ readSnapshot: async () => null });
  const headers = await signedIn();
  assert.equal((await open('/', { headers })).status, 200);
  const view = await open('/_development/', { headers });
  assert.equal(view.status, 503);
  assert.match(view.headers.get('Content-Type'), /^text\/html/);
  assert.match(view.headers.get('Content-Security-Policy'), /frame-ancestors 'self'/);
  assert.match(await view.text(), /No snapshot has been added yet/);
  assert.equal((await open('/_development/data.js', { headers })).status, 503);
});

test('an unreadable snapshot is reported without its content, and the next request tries again', async () => {
  let broken = true;
  const logged = [];
  const { open } = dashboard({ log: line => logged.push(line), readSnapshot: async () => { if (broken) throw new Error('Storage answered 403.'); return snapshot; } });
  const headers = await signedIn();
  const view = await open('/_development/?view=code', { headers });
  assert.equal(view.status, 503);
  const text = await view.text();
  assert.match(text, /The snapshot could not be read/);
  assert.doesNotMatch(text, /403/);
  assert.deepEqual(logged, ['Dashboard snapshot: Storage answered 403.']);
  broken = false;
  assert.equal((await open('/_development/', { headers })).status, 200);
});

test('a new snapshot replaces the old one in every view', async () => {
  let current = snapshot;
  const { open } = dashboard({ readSnapshot: async () => current });
  const headers = await signedIn();
  await open('/_development/data.js', { headers });
  current = { ...snapshot, data: { ...data, workspace: 'Newer workspace' } };
  assert.match(await (await open('/_development/data.js', { headers })).text(), /Newer workspace/);
});

test('the server answers the platform probe on any host, and keeps Authy cookies apart through sign-in and sign-out', async t => {
  const calls = [];
  const authy = {
    ...testAuthy, server: authyIssuer,
    async redeem(fields) {
      calls.push(fields);
      return Response.json({ token_type: 'Bearer', access_token: 'fake.access.token', refresh_token: 'synthetic-refresh-token', expires_in: 300 });
    },
    async validate() { return { sub: testSubject }; },
  };
  const server = createAzureDashboardServer({ site, readSnapshot: async () => snapshot, env: dashboardEnv, authy, revision: 'a'.repeat(40) }).listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const wire = (path, headers = {}, method = 'GET') => new Promise((resolve, reject) => {
    const request = httpRequest({ host: '127.0.0.1', port: server.address().port, path, method, headers: { Host: dashboardHost, ...headers } }, response => {
      const chunks = [];
      response.on('data', chunk => chunks.push(chunk));
      response.on('end', () => resolve({ status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks).toString() }));
    });
    request.on('error', reject);
    request.end();
  });
  const health = await wire('/health', { Host: '100.64.0.7:8080' });
  assert.equal(health.status, 200);
  assert.deepEqual(JSON.parse(health.body), { status: 'ok', mode: 'azure-dashboard', revision: 'a'.repeat(40) });
  assert.equal((await wire('/', { Host: '100.64.0.7:8080', 'X-Forwarded-Host': dashboardHost })).status, 404);
  assert.equal((await wire('//dashboard.mrsoftware.dk/')).status, 400);
  const signIn = await wire('/auth/sign-in?return=%2F%3Fdevelopment%3Dtradey', { 'X-Forwarded-Host': 'other.example.test', 'X-Forwarded-Proto': 'http' });
  assert.equal(signIn.status, 303);
  const authorize = new URL(signIn.headers.location);
  assert.equal(authorize.origin, authyIssuer);
  assert.equal(authorize.searchParams.get('client_id'), dashboardEnv.DASHBOARD_AUTHY_CLIENT_ID);
  assert.equal(authorize.searchParams.get('redirect_uri'), origin + '/auth/callback');
  assert.equal(authorize.searchParams.get('code_challenge_method'), 'S256');
  const callback = await wire('/auth/callback?code=synthetic-code-1234&state=' + authorize.searchParams.get('state'), { Cookie: signIn.headers['set-cookie'][0].split(';')[0] });
  assert.equal(callback.status, 303);
  assert.equal(callback.headers.location, '/?development=tradey');
  assert.equal(calls[0].redirect_uri, origin + '/auth/callback');
  assert.deepEqual(callback.headers['set-cookie'].map(cookie => cookie.split('=')[0]).sort(), Object.values(dashboardCookies).sort());
  assert.ok(callback.headers['set-cookie'].every(cookie => /; Path=\/; Secure; HttpOnly; SameSite=/.test(cookie) && !/; Domain=/i.test(cookie)));
  assert.equal((await wire('/auth/sign-out', { Origin: 'https://other.example.test' }, 'POST')).status, 403);
  const signOut = await wire('/auth/sign-out', { Origin: origin }, 'POST');
  assert.equal(signOut.status, 303);
  assert.ok(signOut.headers['set-cookie'].length === 3 && signOut.headers['set-cookie'].every(cookie => cookie.endsWith('Max-Age=0')));
});
