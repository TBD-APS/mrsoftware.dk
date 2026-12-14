import { once } from 'node:events';
import { request as httpRequest } from 'node:http';
import assert from 'node:assert/strict';
import test from 'node:test';
import { backofficeHost, createAzureBackofficeHandler, createAzureBackofficeServer } from '../tools/azure-backoffice-origin.mjs';
import { AuthyUnavailable, authyIssuer, loginCookie, refreshCookie, sessionCookie } from '../commercial/server/identity.mjs';

const origin = 'https://' + backofficeHost;
const person = '11111111-1111-4111-8111-111111111111';
const client = '22222222-2222-4222-8222-222222222222';
const env = { AUTHY_CLIENT_ID: client, BACKOFFICE_PEOPLE: person + '=owner@example.test' };
const shell = {
  home: '<h1>Private Azure shell</h1>',
  unavailable: '<h1>Module unavailable</h1>',
  assets: new Map([['/_astro/shell.js', { body: '/* shell script */', type: 'text/javascript; charset=utf-8' }]]),
};
const authy = {
  server: authyIssuer,
  verify: async request => {
    switch (request.headers.get('Authorization')) {
      case 'Bearer approved': return { sub: person, email: 'ignored@example.test' };
      case 'Bearer signed-in': return { sub: client, email: 'owner@example.test' };
      case 'Bearer unavailable': throw new AuthyUnavailable();
      default: return null;
    }
  },
};
const doc = { Accept: 'text/html' };
const approved = { Authorization: 'Bearer approved' };
const opts = { shell, env, authy };
const handle = createAzureBackofficeHandler(opts);
const open = (path, headers, method) => handle(new Request(origin + path, { method, headers }));

test('exact private origin is required; anonymous navigation signs in while APIs give 401', async () => {
  for (const host of ['demos.mrsoftware.dk', 'mrsoftware.dk', 'backoffice.mrsoftware.dk.example.test']) {
    const response = await handle(new Request('https://' + host + '/backoffice/', { headers: { ...doc, ...approved, 'X-Forwarded-Host': backofficeHost } }));
    assert.equal(response.status, 404);
    assert.equal(response.headers.get('X-Robots-Tag'), 'noindex, nofollow, noarchive');
  }
  for (const path of ['/', '/backoffice/', '/backoffice/newsletter/']) {
    const response = await open(path, doc);
    assert.equal(response.status, 303);
    assert.match(response.headers.get('Location'), /^\/auth\/sign-in\?return=/);
    assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
  }
  assert.equal((await open('/api/backoffice/session', doc)).status, 401);
  assert.equal((await open('/mcp/cms', doc)).status, 401);
  assert.equal((await open('/shippy/', doc)).status, 404);
});

test('missing settings, Authy outage and signed-in people outside the allowlist fail closed', async () => {
  const absent = createAzureBackofficeHandler({ shell, authy });
  assert.equal((await absent(new Request(origin + '/backoffice/', { headers: { ...doc, ...approved } }))).status, 503);
  assert.equal((await open('/backoffice/', { ...doc, Authorization: 'Bearer unavailable' })).status, 503);
  const noAccess = await open('/backoffice/', { ...doc, Authorization: 'Bearer signed-in' });
  assert.equal(noAccess.status, 403);
  assert.match(await noAccess.text(), /No access to backoffice/);
  const session = await open('/api/backoffice/session', { Authorization: 'Bearer signed-in' });
  assert.equal(session.status, 403);
  assert.equal((await open('/health')).status, 200);
});

test('approved people see only the protected shell and allowlisted session identity; no module data is exposed', async () => {
  const home = await open('/backoffice/', approved);
  assert.equal(home.status, 200);
  assert.equal(await home.text(), shell.home);
  assert.equal(home.headers.get('Cache-Control'), 'private, no-store');
  assert.equal((await open('/', approved)).headers.get('Location'), '/backoffice/');
  assert.deepEqual(await (await open('/api/backoffice/session', approved)).json(), { email: 'owner@example.test' });
  for (const path of ['/backoffice/?page=home', '/backoffice/cms/', '/backoffice/cms/live/', '/backoffice/newsletter/', '/backoffice/youtube/', '/backoffice/seo/', '/backoffice/feature-flags/']) {
    const response = await open(path, approved);
    assert.equal(response.status, 503, path);
    assert.equal(await response.text(), shell.unavailable);
  }
  for (const path of ['/api/backoffice/seo/reports', '/api/backoffice/newsletter/send', '/api/backoffice/youtube', '/api/v1/features', '/api/cms/publish', '/mcp/cms']) {
    for (const method of ['GET', 'POST']) {
      const response = await open(path, approved, method);
      assert.equal(response.status, 503, path);
      assert.deepEqual(await response.json(), { error: 'This module is not connected to the Azure Backoffice.' });
    }
  }
  assert.equal((await open('/backoffice/', approved, 'POST')).status, 405);
});

test('only packaged assets can be read without sign-in; HEAD carries no body', async () => {
  const asset = await open('/_astro/shell.js');
  assert.equal(asset.status, 200);
  assert.equal(await asset.text(), '/* shell script */');
  for (const path of ['/unavailable/', '/_astro/worker.mjs', '/.env', '/assets/private.js', '/_astro/%2f..%2f.git/config']) {
    assert.equal((await open(path, approved)).status, 404, path);
  }
  const head = await open('/backoffice/', approved, 'HEAD');
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
});

test('Node origin checks Host and preserves distinct Secure Authy cookies across PKCE callback and logout', async t => {
  const calls = [];
  const adapter = {
    ...authy,
    async redeem(fields) {
      calls.push(fields);
      return Response.json({ token_type: 'Bearer', access_token: 'fake.access.token', refresh_token: 'synthetic-refresh-token', expires_in: 300 });
    },
    async validate() { return { sub: person }; },
  };
  const server = createAzureBackofficeServer({ ...opts, authy: adapter }).listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const wire = (path, headers = {}, method = 'GET') => new Promise((resolve, reject) => {
    const request = httpRequest({ host: '127.0.0.1', port: server.address().port, path, method, headers: { Host: backofficeHost, ...headers } }, response => {
      const chunks = [];
      response.on('data', chunk => chunks.push(chunk));
      response.on('end', () => resolve({ status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks).toString() }));
    });
    request.on('error', reject);
    request.end();
  });
  assert.equal((await wire('/backoffice/', { Host: 'mrsoftware.dk', 'X-Forwarded-Host': backofficeHost, ...approved })).status, 404);
  assert.equal((await wire('//backoffice.mrsoftware.dk/backoffice/')).status, 400);
  const signIn = await wire('/auth/sign-in?return=%2Fbackoffice%2Fseo%2F', { 'X-Forwarded-Host': 'other.example.test', 'X-Forwarded-Proto': 'http' });
  assert.equal(signIn.status, 303);
  const authorize = new URL(signIn.headers.location);
  assert.equal(authorize.origin, authyIssuer);
  assert.equal(authorize.searchParams.get('redirect_uri'), origin + '/auth/callback');
  assert.equal(authorize.searchParams.get('code_challenge_method'), 'S256');
  const pending = signIn.headers['set-cookie'][0].split(';')[0];
  const callback = await wire('/auth/callback?code=synthetic-code-1234&state=' + authorize.searchParams.get('state'), { Cookie: pending });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].redirect_uri, origin + '/auth/callback');
  assert.equal(callback.status, 303);
  assert.equal(callback.headers.location, '/backoffice/seo/');
  const names = [loginCookie, sessionCookie, refreshCookie];
  assert.equal(callback.headers['set-cookie'].length, names.length);
  for (const [index, cookie] of callback.headers['set-cookie'].entries()) {
    assert.ok(cookie.startsWith(names[index] + '='));
    assert.match(cookie, /; Path=\/; Secure; HttpOnly; SameSite=/);
    assert.doesNotMatch(cookie, /; Domain=/i);
  }
  assert.equal((await wire('/auth/sign-out', { Origin: 'https://other.example.test' }, 'POST')).status, 403);
  assert.equal((await wire('/auth/refresh', { Origin: 'https://other.example.test' }, 'POST')).status, 403);
  const logout = await wire('/auth/sign-out', { Origin: origin }, 'POST');
  assert.equal(logout.status, 303);
  assert.equal(logout.headers['set-cookie'].length, 3);
  assert.ok(logout.headers['set-cookie'].every(cookie => cookie.endsWith('Max-Age=0')));
  assert.equal((await wire('/backoffice/', approved, 'HEAD')).body, '');
});
