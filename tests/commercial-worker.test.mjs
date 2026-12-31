import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { generateKeyPair, SignJWT } from 'jose';
import { productionClientId, productionCommercial, productionOwner } from './helpers/production-commercial.mjs';

const backoffice = 'backoffice.mrsoftware.dk';
const staff = '00000000-0000-4000-8000-0000000000b2';
const outsider = '00000000-0000-4000-8000-0000000000c3';
// What a browser sends for a top-level page load.
const pageLoad = { Accept: 'text/html,application/xhtml+xml', 'Sec-Fetch-Dest': 'document' };
const signInFor = location => {
  const target = new URL(location, `https://${backoffice}`);
  assert.equal(target.origin, `https://${backoffice}`);
  assert.equal(target.pathname, '/auth/sign-in');
  return target.searchParams.get('return');
};

test('built production Worker sends signed-in visitors and retired sales links to CMS', async t => {
  const app = await productionCommercial(t);
  const jwt = await app.token();
  const denied = await app.request('/?view=customers', { host: backoffice });
  assert.equal(denied.status, 401);
  assert.equal(denied.headers.get('cache-control'), 'private, no-store');
  const signIn = await app.request('/?view=customers', { host: backoffice, headers: pageLoad });
  assert.equal(signIn.status, 303);
  assert.equal(signIn.headers.get('cache-control'), 'private, no-store');
  assert.equal(signInFor(signIn.headers.get('location')), '/backoffice/');
  for (const bearer of [false, true]) {
    const entry = await app.request('/?view=customers', { host: backoffice, jwt, bearer });
    assert.equal(entry.status, 307);
    assert.equal(entry.headers.get('location'), 'https://backoffice.mrsoftware.dk/backoffice/');
    assert.equal(entry.headers.get('cache-control'), 'private, no-store');
  }
  const bookmark = await app.request('/backoffice/?view=customer&id=synthetic', { host: backoffice, jwt });
  assert.equal(bookmark.status, 307);
  assert.equal(bookmark.headers.get('location'), 'https://backoffice.mrsoftware.dk/backoffice/');
});

test('approved backoffice users see their CMS roles and the deployed Worker rejects legacy sales routes', async t => {
  const app = await productionCommercial(t, {
    people: `${productionOwner}=owner@example.test,${staff.toUpperCase()}=Staff@Example.Test`,
    bindings: { CMS_BACKOFFICE_ENABLED: 'true', CMS_AUTHORING_ENABLED: 'true', CMS_EDITOR_SUBJECTS: productionOwner },
  });
  for (const [sub, email, permissions] of [[productionOwner, 'owner@example.test', ['edit', 'read']], [staff, 'staff@example.test', []]]) {
    // An email claim in the token never decides who the person is.
    const jwt = await app.token({ sub, email: 'unknown@example.test' });
    const request = (path, method = 'GET') => app.request(path, { host: backoffice, jwt, method });
    const session = await request('/api/backoffice/session');
    assert.equal(session.status, 200);
    assert.deepEqual(await session.json(), { email, customerWorkspace: { applicationId: 'mrsoftware-website', organization: null, registeredClient: null } });
    assert.equal(session.headers.get('cache-control'), 'private, no-store');
    const flags = await request('/api/backoffice/feature-flags');
    assert.equal(flags.status, 200);
    assert.equal(flags.headers.get('cache-control'), 'private, no-store');
    assert.deepEqual(await flags.json(), { editorial: { backoffice: true, authoring: true, publishing: false, media: false, pictures: false, permissions } });
    assert.equal((await request('/api/backoffice/feature-flags', 'POST')).status, 405);
    for (const path of ['/pricing/', '/api/catalog', '/api/backoffice/state', '/api/backoffice/today', '/api/backoffice/leads.csv', '/api/backoffice/customers', '/api/backoffice/opportunities', '/api/backoffice/quotes', '/api/backoffice/voice/session']) {
      const retired = await request(path, path.endsWith('/session') || path.endsWith('/customers') ? 'POST' : 'GET');
      assert.equal(retired.status, 404, path);
      assert.equal(retired.headers.get('cache-control'), 'private, no-store');
    }
  }
  // A valid Authy sign-in for someone who is not on BACKOFFICE_PEOPLE, even one whose
  // claims name an approved email.
  const stranger = await app.token({ sub: outsider, email: 'owner@example.test' });
  const refused = await app.request('/api/backoffice/feature-flags', { host: backoffice, jwt: stranger });
  assert.equal(refused.status, 403);
  assert.equal(refused.headers.get('cache-control'), 'private, no-store');
  const noAccess = await app.request('/backoffice/', { host: backoffice, jwt: stranger, headers: pageLoad });
  assert.equal(noAccess.status, 403);
  assert.equal(noAccess.headers.get('cache-control'), 'private, no-store');
  assert.match(noAccess.headers.get('content-type'), /^text\/html/);
  assert.match(await noAccess.text(), /No access to backoffice/);
  assert.equal((await app.db.prepare('SELECT count(*) AS total FROM sales_customers').first()).total, 0);
});

test('production routing protects actual private HTML on every host and opens only compiled code to sign-in', async t => {
  const app = await productionCommercial(t);
  const html = await readFile(new URL('../.commercial-dist/backoffice/index.html', import.meta.url), 'utf8');
  const scripts = [...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map(m => m[1]);
  const policy = JSON.parse(await readFile(new URL('../.local/commercial-asset-policy.json', import.meta.url), 'utf8'));
  assert.ok(scripts.length > 0);
  const jwt = await app.token();
  const compiled = route => /^\/(?:_astro|assets)\//.test(route);
  for (const route of new Set(['/backoffice/', '/backoffice/index.html', '/backoffice/feature-flags/', '/api/backoffice/feature-flags', ...scripts, ...policy.protectedAssets])) {
    for (const host of ['demos.mrsoftware.dk', 'unknown.example.test']) assert.equal((await app.request(route, { host, jwt })).status, 404, `${host}${route}`);
    if (['/backoffice/cms/index.html', '/backoffice/cms/live/index.html', '/backoffice/cms/activity/index.html', '/backoffice/cms/languages/index.html', '/backoffice/cms/platform/index.html'].includes(route)) continue;
    if (compiled(route)) {
      // Page code and fonts hold no records: the sign-in and no-access pages need them
      // before a session exists. They stay private to this host and uncached.
      const open = await app.request(route, { host: backoffice });
      assert.equal(open.status, 200, route);
      assert.equal(open.headers.get('cache-control'), 'private, no-store');
      continue;
    }
    const denied = await app.request(route, { host: backoffice });
    assert.equal(denied.status, 401, route);
    assert.equal(denied.headers.get('cache-control'), 'private, no-store');
    assert.match(denied.headers.get('content-type'), /application\/json/);
    const page = await app.request(route, { host: backoffice, headers: pageLoad });
    if (route.startsWith('/api/')) assert.equal(page.status, 401, route);
    else {
      assert.equal(page.status, 303, route);
      assert.equal(page.headers.get('cache-control'), 'private, no-store');
      assert.equal(signInFor(page.headers.get('location')), route);
    }
    // A frame or a script never follows a redirect to sign-in.
    for (const destination of ['iframe', 'script', 'empty']) {
      assert.equal((await app.request(route, { host: backoffice, headers: { ...pageLoad, 'Sec-Fetch-Dest': destination } })).status, 401, `${destination} ${route}`);
    }
    assert.equal((await app.request(route, { host: backoffice, method: 'POST', headers: pageLoad })).status, 401, `POST ${route}`);
    const response = await app.request(route, { host: backoffice, jwt });
    assert.ok([200, 307, 308].includes(response.status));
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
  }
  for (const route of ['/backoffice/cms/', '/backoffice/cms', '/backoffice/cms/index.html', '/backoffice/cms/live/', '/backoffice/cms/live/index.html', '/backoffice/cms/live/frame',
    '/backoffice/cms/activity/', '/backoffice/cms/activity', '/backoffice/cms/activity/index.html',
    '/backoffice/cms/languages/', '/backoffice/cms/languages', '/backoffice/cms/languages/index.html']) {
    const disabled = await app.request(route, { host: backoffice, jwt });
    assert.equal(disabled.status, 404);
    assert.equal(disabled.headers.get('cache-control'), 'private, no-store');
  }
  for (const route of ['/backoffice/cms/platform/', '/backoffice/cms/platform', '/backoffice/cms/platform/index.html', '/api/cms/platform/open', '/auth/platform-cms/sign-in']) {
    for (const session of [undefined, jwt]) {
      const disabled = await app.request(route, { host: backoffice, jwt: session });
      assert.equal(disabled.status, 404, route);
      assert.equal(disabled.headers.get('cache-control'), 'private, no-store');
    }
  }
  // A return address never leaves backoffice.
  for (const [route, back] of [['/backoffice/youtube/?draft=1', '/backoffice/youtube/?draft=1'], ['//wrong.example.test/backoffice/', '/backoffice/'], ['/backoffice/%2F%2Fwrong.example.test', '/backoffice/%2F%2Fwrong.example.test']]) {
    const page = await app.request(route, { host: backoffice, headers: pageLoad });
    assert.equal(page.status, 303, route);
    assert.equal(signInFor(page.headers.get('location')), back, route);
  }
  assert.equal((await app.request('/')).status, 200);
  assert.equal((await app.request('/pricing/')).status, 200);
  assert.equal((await app.request(scripts[0].replace('/_astro/', '/%5Fastro/'))).status, 404);
  // Sign-in itself lives only on the private host and starts at the fixed issuer.
  assert.equal((await app.request('/auth/sign-in')).status, 404);
  const start = await app.request('/auth/sign-in?return=%2Fbackoffice%2Fnewsletter%2F', { host: backoffice });
  assert.equal(start.status, 303);
  const authorize = new URL(start.headers.get('location'));
  assert.equal(`${authorize.origin}${authorize.pathname}`, 'https://authy.mrsoftware.dk/authorize');
  assert.equal(authorize.searchParams.get('client_id'), productionClientId);
  assert.equal(authorize.searchParams.get('redirect_uri'), 'https://backoffice.mrsoftware.dk/auth/callback');
  assert.equal(authorize.searchParams.get('code_challenge_method'), 'S256');
});

test('the production bundle accepts only live Authy tokens for this client, by cookie or Bearer', async t => {
  const revoked = new Set();
  let reachable = true;
  const app = await productionCommercial(t, { active: async token => {
    if (!reachable) throw Error('Authy is unreachable');
    return !revoked.has(token);
  } });
  const now = Math.floor(Date.now() / 1000);
  const request = (jwt, options = {}) => app.request('/api/backoffice/session', { host: backoffice, jwt, ...options });
  const valid = await app.token();
  for (const bearer of [false, true]) assert.equal((await request(valid, { bearer })).status, 200);
  assert.deepEqual(app.introspections, [valid, valid]);

  const { privateKey: foreignKey } = await generateKeyPair('RS256');
  const forged = await new SignJWT({ iss: 'https://authy.mrsoftware.dk', aud: productionClientId, sub: productionOwner, iat: now, exp: now + 900 })
    .setProtectedHeader({ alg: 'RS256', kid: 'production-test' }).sign(foreignKey);
  const symmetric = await new SignJWT({ iss: 'https://authy.mrsoftware.dk', aud: productionClientId, sub: productionOwner, iat: now, exp: now + 900 })
    .setProtectedHeader({ alg: 'HS256' }).sign(new TextEncoder().encode('x'.repeat(32)));
  const unsigned = `${Buffer.from(JSON.stringify({ alg: 'none' })).toString('base64url')}.${Buffer.from(JSON.stringify({ iss: 'https://authy.mrsoftware.dk', aud: productionClientId, sub: productionOwner, iat: now, exp: now + 900 })).toString('base64url')}.`;
  const rejected = [
    ['another client', await app.token({ aud: '99999999-2222-4333-8444-555555555555' })],
    ['the dashboard audience', await app.token({ aud: 'a'.repeat(64) })],
    ['another issuer', await app.token({ iss: 'https://authy.example.test' })],
    ['a Cloudflare Access issuer', await app.token({ iss: 'https://commercial-test.cloudflareaccess.com' })],
    ['an expired token', await app.token({ exp: now - 60 })],
    ['a token from the future', await app.token({ iat: now + 600 })],
    ['a token without a subject', await app.token({ sub: undefined })],
    ['a non-Entra subject', await app.token({ sub: 'synthetic-owner' })],
    ['a foreign signing key', forged],
    ['a symmetric signature', symmetric],
    ['an unsigned token', unsigned],
  ];
  for (const [label, jwt] of rejected) {
    for (const bearer of [false, true]) {
      const response = await request(jwt, { bearer });
      assert.equal(response.status, 401, `${label} (${bearer ? 'Bearer' : 'cookie'})`);
      assert.equal(response.headers.get('cache-control'), 'private, no-store');
    }
  }
  // A token that fails its signature or claims is never sent to Authy.
  assert.equal(app.introspections.length, 2);
  // Only the Bearer scheme or the exact host-only cookie carry a session.
  for (const headers of [{ Authorization: `Basic ${valid}` }, { Authorization: valid }, { Cookie: `mr-backoffice=${valid}` }, { Cookie: `__Host-mr-backoffice-refresh=${valid}` }]) {
    assert.equal((await app.request('/api/backoffice/session', { host: backoffice, headers })).status, 401, JSON.stringify(headers).slice(0, 40));
  }
  assert.equal(app.introspections.length, 2);

  // A revoked sign-in stops on the next request, even though the token still verifies.
  revoked.add(valid);
  for (const bearer of [false, true]) assert.equal((await request(valid, { bearer })).status, 401);
  assert.equal((await request(valid, { headers: pageLoad })).status, 401);
  const page = await app.request('/backoffice/', { host: backoffice, jwt: valid, headers: pageLoad });
  assert.equal(page.status, 303);
  assert.equal(signInFor(page.headers.get('location')), '/backoffice/');

  // An unreachable Authy refuses the request; it never lets it through.
  reachable = false;
  const unavailable = await request(await app.token());
  assert.equal(unavailable.status, 503);
  assert.equal(unavailable.headers.get('cache-control'), 'private, no-store');
});
