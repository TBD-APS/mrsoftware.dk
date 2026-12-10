import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SignJWT, generateKeyPair } from 'jose';
import { authyIssuer, identitySettings, peopleSettings, sessionCookie } from '../commercial/server/identity.mjs';
import { createApplication } from '../commercial/server/application.mjs';
import { commercialSettings, ownerSubject } from './helpers/commercial.mjs';
import { syntheticAuthy } from './helpers/authy-tokens.mjs';

const authy = await syntheticAuthy();
const app = createApplication({ authy: authy.adapter });
const backoffice = 'https://backoffice.mrsoftware.dk';
const assets = { fetch: async request => new Response('page ' + new URL(request.url).pathname, { headers: { 'Content-Type': 'text/html; charset=utf-8' } }) };
const get = (path, headers = {}, env = {}) => app.fetch(new Request(backoffice + path, { headers }), { ...commercialSettings, ASSETS: assets, ...env });
const cookie = jwt => ({ Cookie: `${sessionCookie}=${jwt}` });
const session = (jwt, env = {}) => get('/api/backoffice/session', jwt ? cookie(jwt) : {}, env);

test('A signed, active Authy token in the session cookie opens backoffice, with the email from BACKOFFICE_PEOPLE', async () => {
  const response = await session(await authy.token());
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { email: 'william@example.test', customerWorkspace: { applicationId: 'mrsoftware-website', organization: null, registeredClient: null } });
  assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
  assert.deepEqual(authy.calls.at(-1), { path: '/introspect', form: { client_id: commercialSettings.AUTHY_CLIENT_ID, token: authy.calls.at(-1).form.token } });
  const bearer = await get('/api/backoffice/session', { Authorization: 'Bearer ' + await authy.token() });
  assert.equal(bearer.status, 200);
});

test('Missing, forged, wrong issuer or audience and expired Authy tokens fail closed', async () => {
  const valid = await authy.token();
  const parts = valid.split('.');
  parts[2] = (parts[2][0] === 'A' ? 'B' : 'A') + parts[2].slice(1);
  const now = Math.floor(Date.now() / 1000);
  for (const jwt of [null, 'forged', parts.join('.'), await authy.token({ aud: '99999999-9999-4999-8999-999999999999' }), await authy.token({ iss: 'https://authy.example.test' }),
    await authy.token({ iss: 'https://mr-saasy.cloudflareaccess.com' }), await authy.token({ exp: 1 }), await authy.token({ nbf: now + 3600 }), await authy.token({ iat: now + 3600 }),
    await authy.token({ sub: '' }), await authy.token({ sub: 'synthetic-owner' }), await authy.token({ sub: undefined }), await authy.token({ exp: undefined }), await authy.token({ iat: undefined })]) {
    assert.equal((await session(jwt)).status, 401);
  }
  // A malformed Authorization header is not replaced by the cookie.
  assert.equal((await get('/api/backoffice/session', { Authorization: 'Basic abc', ...cookie(valid) })).status, 401);
});

test('Another key, algorithm or a Cloudflare Access header cannot replace an Authy sign-in', async () => {
  const other = await generateKeyPair('RS256');
  const now = Math.floor(Date.now() / 1000);
  const claims = { iss: authyIssuer, aud: commercialSettings.AUTHY_CLIENT_ID, sub: ownerSubject, iat: now, exp: now + 900 };
  assert.equal((await session(await new SignJWT(claims).setProtectedHeader({ alg: 'RS256', kid: 'synthetic-authy' }).sign(other.privateKey))).status, 401);
  assert.equal((await session(await new SignJWT(claims).setProtectedHeader({ alg: 'HS256' }).sign(new TextEncoder().encode('synthetic-secret-at-least-32-bytes-long')))).status, 401);
  assert.equal((await get('/api/backoffice/session', { 'Cf-Access-Jwt-Assertion': await authy.token() })).status, 401);
});

test('A revoked sign-in stops at once, and an unreachable Authy refuses instead of letting the request through', async () => {
  const jwt = await authy.token();
  assert.equal((await session(jwt)).status, 200);
  authy.revoke(jwt);
  assert.equal((await session(jwt)).status, 401);
  const fresh = await authy.token();
  authy.setAvailable(false);
  try {
    const response = await session(fresh);
    assert.equal(response.status, 503);
    assert.match((await response.json()).error, /could not be checked/);
    assert.match(response.headers.get('Cache-Control'), /no-store/);
  } finally { authy.setAvailable(true); }
});

test('A signed-in person outside BACKOFFICE_PEOPLE is refused, and incomplete settings refuse every request', async () => {
  const outsider = '44444444-4444-4444-8444-444444444444';
  assert.equal((await session(await authy.token({ sub: outsider }))).status, 403);
  assert.equal((await session(await authy.token({ sub: outsider.toUpperCase() }), { BACKOFFICE_PEOPLE: ` ${outsider}=Other@Example.test , ${ownerSubject}=william@example.test ` })).status, 200);
  for (const setting of ['AUTHY_CLIENT_ID', 'BACKOFFICE_PEOPLE']) assert.equal((await session(await authy.token(), { [setting]: '' })).status, 401);
  for (const people of ['*', 'william@example.test', `${ownerSubject}=invalid`, `${ownerSubject}=a@example.test,${ownerSubject}=b@example.test`, `${ownerSubject}=a@example.test=b`])
    assert.equal((await session(await authy.token(), { BACKOFFICE_PEOPLE: people })).status, 401);
});

test('People settings map subjects to unique emails', () => {
  const settings = identitySettings({ ...commercialSettings, AUTHY_CLIENT_ID: commercialSettings.AUTHY_CLIENT_ID.toUpperCase() });
  assert.equal(settings.clientId, commercialSettings.AUTHY_CLIENT_ID);
  assert.deepEqual([...settings.people], [[ownerSubject, 'william@example.test']]);
  assert.equal(peopleSettings({ BACKOFFICE_PEOPLE: `${ownerSubject}=a@example.test,55555555-5555-4555-8555-555555555555=A@example.test` }), null);
  assert.equal(peopleSettings({ BACKOFFICE_PEOPLE: Array.from({ length: 51 }, (_, index) => `00000000-0000-4000-8000-${String(index).padStart(12, '0')}=p${index}@example.test`).join(',') }), null);
});

test('Page loads without a session go to sign-in; frames, scripts and API clients get 401', async () => {
  for (const [headers, path] of [[{ 'Sec-Fetch-Dest': 'document' }, '/backoffice/newsletter/?campaign=1'], [{ Accept: 'text/html,application/xhtml+xml' }, '/backoffice/seo/']]) {
    const response = await get(path, headers);
    assert.equal(response.status, 303);
    assert.equal(response.headers.get('Location'), '/auth/sign-in?return=' + encodeURIComponent(path));
    assert.match(response.headers.get('Cache-Control'), /no-store/);
  }
  for (const headers of [{ 'Sec-Fetch-Dest': 'iframe', Accept: 'text/html' }, { 'Sec-Fetch-Dest': 'empty' }, { Accept: '*/*' }]) {
    const response = await get('/backoffice/', headers);
    assert.equal(response.status, 401);
    assert.match(response.headers.get('Cache-Control'), /no-store/);
  }
  assert.equal((await get('/api/backoffice/session', { 'Sec-Fetch-Dest': 'document' })).status, 401);
  // Compiled page code loads without a session; it holds no records.
  assert.equal((await get('/_astro/backoffice.js')).status, 200);
});

test('A page load by someone who may not use backoffice shows a plain no-access page', async () => {
  const response = await get('/backoffice/', { 'Sec-Fetch-Dest': 'document', ...cookie(await authy.token({ sub: '44444444-4444-4444-8444-444444444444' })) });
  assert.equal(response.status, 403);
  assert.match(response.headers.get('Content-Type'), /text\/html/);
  assert.match(await response.text(), /No access to backoffice[\s\S]*action="\/auth\/sign-out"/);
  const page = await get('/backoffice/', { 'Sec-Fetch-Dest': 'document', ...cookie(await authy.token()) });
  assert.equal(page.status, 200);
  assert.equal(await page.text(), 'page /backoffice/');
});
