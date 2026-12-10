import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { loginCookie, refreshCookie, sessionCookie } from '../commercial/server/identity.mjs';
import { safeReturn } from '../commercial/server/authy-session.mjs';
import { createApplication } from '../commercial/server/application.mjs';
import { commercialSettings } from './helpers/commercial.mjs';
import { syntheticAuthy } from './helpers/authy-tokens.mjs';

const authy = await syntheticAuthy();
const app = createApplication({ authy: authy.adapter });
const backoffice = 'https://backoffice.mrsoftware.dk';
const callback = backoffice + '/auth/callback';
const assets = { fetch: async request => new Response('page ' + new URL(request.url).pathname, { headers: { 'Content-Type': 'text/html; charset=utf-8' } }) };
const env = { ...commercialSettings, ASSETS: assets };
const call = (path, init = {}, host = backoffice) => app.fetch(new Request(host + path, { redirect: 'manual', ...init }), env);
const setCookies = response => Object.fromEntries(response.headers.getSetCookie().map(line => {
  const [pair, ...attributes] = line.split('; ');
  const index = pair.indexOf('=');
  return [pair.slice(0, index), { value: pair.slice(index + 1), attributes }];
}));
const cookieHeader = values => Object.entries(values).map(([name, value]) => `${name}=${value}`).join('; ');
const base64url = bytes => Buffer.from(bytes).toString('base64url');

async function startSignIn(path = '/backoffice/newsletter/?campaign=7') {
  const response = await call('/auth/sign-in?return=' + encodeURIComponent(path));
  assert.equal(response.status, 303);
  const target = new URL(response.headers.get('Location'));
  const pending = setCookies(response)[loginCookie];
  return { response, target, pending };
}

test('Sign-in sends the browser to Authy with PKCE and remembers where to return', async () => {
  const { response, target, pending } = await startSignIn();
  assert.equal(target.origin + target.pathname, 'https://authy.example.test/authorize');
  const query = Object.fromEntries(target.searchParams);
  assert.deepEqual(Object.keys(query).sort(), ['client_id', 'code_challenge', 'code_challenge_method', 'redirect_uri', 'response_type', 'state']);
  assert.equal(query.client_id, commercialSettings.AUTHY_CLIENT_ID);
  assert.equal(query.redirect_uri, callback);
  assert.equal(query.response_type, 'code');
  assert.equal(query.code_challenge_method, 'S256');
  assert.match(query.state, /^[A-Za-z0-9_-]{43}$/);
  const [state, verifier] = pending.value.split('.');
  assert.equal(state, query.state);
  assert.equal(query.code_challenge, base64url(createHash('sha256').update(verifier).digest()));
  assert.deepEqual(pending.attributes, ['Path=/', 'Secure', 'HttpOnly', 'SameSite=Lax', 'Max-Age=600']);
  assert.match(response.headers.get('Cache-Control'), /no-store/);
});

test('The callback exchanges the code once and sets HttpOnly session cookies that open backoffice', async () => {
  const { target, pending } = await startSignIn();
  const state = target.searchParams.get('state');
  const code = 'c'.repeat(43);
  const response = await call(`/auth/callback?code=${code}&state=${state}`, { headers: { Cookie: `${loginCookie}=${pending.value}` } });
  assert.equal(response.status, 303);
  assert.equal(response.headers.get('Location'), '/backoffice/newsletter/?campaign=7');
  assert.deepEqual(authy.calls.at(-1), { path: '/token', form: {
    grant_type: 'authorization_code', client_id: commercialSettings.AUTHY_CLIENT_ID, code, redirect_uri: callback, code_verifier: pending.value.split('.')[1],
  } });
  const cookies = setCookies(response);
  assert.deepEqual(cookies[loginCookie].attributes.at(-1), 'Max-Age=0');
  assert.deepEqual(cookies[sessionCookie].attributes, ['Path=/', 'Secure', 'HttpOnly', 'SameSite=Lax', 'Max-Age=900']);
  assert.deepEqual(cookies[refreshCookie].attributes, ['Path=/', 'Secure', 'HttpOnly', 'SameSite=Strict', 'Max-Age=43200']);
  const page = await call('/backoffice/newsletter/', { headers: { 'Sec-Fetch-Dest': 'document', Cookie: `${sessionCookie}=${cookies[sessionCookie].value}` } });
  assert.equal(page.status, 200);
});

test('The callback refuses a wrong or missing state, a bad code and an unusable Authy answer', async () => {
  const { target, pending } = await startSignIn();
  const state = target.searchParams.get('state');
  const before = authy.calls.length;
  for (const [query, headers] of [
    [`code=${'c'.repeat(43)}&state=${state}`, {}],
    [`code=${'c'.repeat(43)}&state=${'x'.repeat(43)}`, { Cookie: `${loginCookie}=${pending.value}` }],
    [`code=bad&state=${state}`, { Cookie: `${loginCookie}=${pending.value}` }],
  ]) {
    const response = await call('/auth/callback?' + query, { headers });
    assert.equal(response.status, 400);
    assert.equal(setCookies(response)[sessionCookie], undefined);
  }
  const refused = await call(`/auth/callback?error=access_denied&state=${state}`, { headers: { Cookie: `${loginCookie}=${pending.value}` } });
  assert.equal(refused.status, 403);
  assert.match(await refused.text(), /Sign-in was refused[\s\S]*href="\/auth\/sign-in\?return=%2Fbackoffice%2Fnewsletter%2F%3Fcampaign%3D7"/);
  assert.equal(setCookies(refused)[sessionCookie], undefined);
  assert.equal(authy.calls.length, before);

  const finish = () => call(`/auth/callback?code=${'c'.repeat(43)}&state=${state}`, { headers: { Cookie: `${loginCookie}=${pending.value}` } });
  try {
    authy.respondToToken(async () => Response.json({ error: 'invalid_grant' }, { status: 400 }));
    assert.equal((await finish()).status, 400);
    for (const grant of [
      async () => ({ ...await authy.defaultGrant(), access_token: await authy.token({ aud: '99999999-9999-4999-8999-999999999999' }) }),
      async () => ({ ...await authy.defaultGrant(), expires_in: 3600 }),
      async () => ({ ...await authy.defaultGrant(), token_type: 'MAC' }),
    ]) {
      authy.respondToToken(async () => Response.json(await grant()));
      const response = await finish();
      assert.equal(response.status, 503);
      assert.equal(setCookies(response)[sessionCookie], undefined);
    }
    authy.respondToToken(async () => Response.json(await authy.defaultGrant()));
    authy.setAvailable(false);
    assert.equal((await finish()).status, 503);
  } finally {
    authy.setAvailable(true);
    authy.respondToToken(async () => Response.json(await authy.defaultGrant()));
  }
});

test('Authy returning after its own sign-out shows the signed-out page', async () => {
  const response = await call('/auth/callback');
  assert.equal(response.status, 303);
  assert.equal(response.headers.get('Location'), '/auth/signed-out');
  const page = await call('/auth/signed-out');
  assert.equal(page.status, 200);
  assert.match(await page.text(), /You are signed out[\s\S]*href="\/auth\/sign-in"/);
  assert.match(page.headers.get('Content-Security-Policy'), /default-src 'none'/);
});

test('Refresh renews both cookies for a same-origin script and keeps them on a rejected token', async () => {
  const headers = { Origin: backoffice, 'X-Requested-With': 'MRSoftware', Cookie: `${refreshCookie}=synthetic-refresh-token-0001` };
  const response = await call('/auth/refresh', { method: 'POST', headers });
  assert.equal(response.status, 204);
  assert.deepEqual(authy.calls.at(-1), { path: '/token', form: { grant_type: 'refresh_token', client_id: commercialSettings.AUTHY_CLIENT_ID, refresh_token: 'synthetic-refresh-token-0001' } });
  const cookies = setCookies(response);
  assert.ok(cookies[sessionCookie].value && cookies[refreshCookie].value);

  const before = authy.calls.length;
  for (const [method, extra] of [['GET', {}], ['POST', { Origin: 'https://attacker.example' }], ['POST', { 'X-Requested-With': '' }], ['POST', { Cookie: '' }]]) {
    const refused = await call('/auth/refresh', { method, headers: { ...headers, ...extra } });
    assert.ok([401, 403, 405].includes(refused.status), `${method} ${JSON.stringify(extra)}`);
  }
  assert.equal(authy.calls.length, before);
  try {
    authy.respondToToken(async () => Response.json({ error: 'invalid_grant' }, { status: 400 }));
    const rejected = await call('/auth/refresh', { method: 'POST', headers });
    assert.equal(rejected.status, 401);
    assert.deepEqual(rejected.headers.getSetCookie(), []);
    authy.setAvailable(false);
    assert.equal((await call('/auth/refresh', { method: 'POST', headers })).status, 503);
  } finally {
    authy.setAvailable(true);
    authy.respondToToken(async () => Response.json(await authy.defaultGrant()));
  }
});

test('Sign-out is a same-origin POST that clears the cookies and signs out of Authy', async () => {
  const confirm = await call('/auth/sign-out');
  assert.equal(confirm.status, 200);
  assert.match(await confirm.text(), /<form method="post" action="\/auth\/sign-out">/);
  // The adapter's Authy is the only other place the form may end up.
  assert.match(confirm.headers.get('Content-Security-Policy'), /form-action 'self' https:\/\/authy\.example\.test;/);
  // Under no-referrer the browser would send `Origin: null` and the POST would be refused.
  assert.equal(confirm.headers.get('Referrer-Policy'), 'same-origin');
  assert.equal((await call('/auth/sign-out', { method: 'POST', headers: { Origin: 'https://attacker.example' } })).status, 403);
  const response = await call('/auth/sign-out', { method: 'POST', headers: { Origin: backoffice } });
  assert.equal(response.status, 303);
  const target = new URL(response.headers.get('Location'));
  assert.equal(target.origin + target.pathname, 'https://authy.example.test/logout');
  assert.deepEqual(Object.fromEntries(target.searchParams), { client_id: commercialSettings.AUTHY_CLIENT_ID, post_logout_redirect_uri: callback });
  const cookies = setCookies(response);
  for (const name of [sessionCookie, refreshCookie, loginCookie]) assert.equal(cookies[name].attributes.at(-1), 'Max-Age=0');
});

test('Prefetches, other hosts and unknown auth paths never start or finish a sign-in', async () => {
  const before = authy.calls.length;
  assert.equal((await call('/auth/sign-in', { headers: { 'Sec-Purpose': 'prefetch;prerender' } })).status, 403);
  assert.equal((await call('/auth/sign-out', { method: 'POST', headers: { Origin: backoffice, 'Sec-Purpose': 'prefetch' } })).status, 403);
  const demo = await call('/auth/sign-in', {}, 'https://demo.mrsoftware.dk');
  assert.notEqual(demo.status, 303);
  assert.deepEqual(demo.headers.getSetCookie(), []);
  assert.equal((await call('/auth/other')).status, 404);
  assert.equal((await call('/auth/sign-in', { method: 'POST' })).status, 405);
  assert.equal(authy.calls.length, before);
  const unconfigured = await app.fetch(new Request(backoffice + '/auth/sign-in'), { ...env, AUTHY_CLIENT_ID: '' });
  assert.equal(unconfigured.status, 503);
});

test('Only a backoffice path on the same host is a return address', () => {
  assert.equal(safeReturn('/backoffice/youtube/?draft=2'), '/backoffice/youtube/?draft=2');
  assert.equal(safeReturn('/backoffice'), '/backoffice');
  for (const value of [null, '', 'https://attacker.example/backoffice/', '//attacker.example/backoffice/', '/backoffice\\..\\x', '/api/backoffice/session', '/backofficex', '/backoffice/\n', '/auth/sign-out'])
    assert.equal(safeReturn(value), '/backoffice/', String(value));
  assert.equal(safeReturn('/backoffice/../auth/sign-out'), '/backoffice/');
  assert.equal(safeReturn('/backoffice/%2e%2e/auth/sign-out'), '/backoffice/');
});
