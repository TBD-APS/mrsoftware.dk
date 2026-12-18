import test from 'node:test';
import assert from 'node:assert/strict';
import { withPlatformCms, pilotPage } from '../cms/platform-cms.mjs';
import { catalogueVersion, context, fakeAuthy, field, otherInstallation, platformFixture, settings, target } from './helpers/platform-cms-fixture.mjs';

const origin = 'https://backoffice.mrsoftware.dk';
const env = { ...settings, BACKOFFICE_HOST: 'backoffice.mrsoftware.dk', AUTHY_CLIENT_ID: '11111111-1111-4111-8111-111111111102' };
const content = { schemaVersion: 'v2', catalogueVersion,
  da: { fields: { [field]: { kind: 'plain', text: 'Kladde' } } }, en: { fields: { [field]: { kind: 'plain', text: 'Draft' } } } };
const signed = { Cookie: '__Host-mr-platform-cms=cms-fixture-token' };
const draft = { context, content, idempotencyKey: 'fixture-draft-0001', expectedVersion: null };

function post(operation, body, extraHeaders = signed, requestOrigin = origin) {
  return new Request(requestOrigin + '/api/cms/platform/' + operation, {
    method: 'POST', body: JSON.stringify(body), headers: { Origin: requestOrigin, 'X-Requested-With': 'MRSoftware',
      'Content-Type': 'application/json', ...extraHeaders },
  });
}

function setup() {
  const peer = platformFixture();
  return { request: withPlatformCms(() => new Response('legacy'), { authy: fakeAuthy, fetcher: peer.fetcher }), peer };
}

test('reads the bound catalogue, saves both languages and previews that exact revision', async () => {
  const { request, peer } = setup();
  const open = await request(post('open', {}), env);
  assert.equal(open.status, 200);
  assert.equal(open.headers.get('Cache-Control'), 'private, no-store');
  const opened = await open.json();
  assert.deepEqual(opened.context, context);
  assert.equal(opened.document, 'home-page');
  const saved = await request(post('draft', draft), env);
  assert.equal(saved.status, 200);
  const { revision, publishedRevision } = await saved.json();
  assert.equal(publishedRevision, null);
  const preview = await request(post('preview', { context, revision }), env);
  assert.equal(preview.status, 200);
  assert.deepEqual((await preview.json()).locales.map(d => d.proposed[field].text), ['Kladde', 'Draft']);
  assert.deepEqual(peer.calls.map(call => call.operation), ['sites', 'read', 'sites', 'draft', 'sites', 'preview']);
  for (const call of peer.calls) {
    assert.equal(call.redirect, 'manual');
    assert.equal(call.authorization, 'Bearer cms-fixture-token');
    assert.match(call.url, /^https:\/\/api\.mrsoftware\.dk\/api\/cms\/v2\//);
    if (call.operation !== 'sites') assert.deepEqual(call.input.target, target);
  }
  assert.equal((await request(post('publish', { context, revision }), env)).status, 404);
  assert.equal(peer.calls.length, 6);
});

test('refuses an open query string before it can choose a document', async () => {
  const { request, peer } = setup();
  const response = await request(new Request(origin + '/api/cms/platform/open?document=contact-page', {
    method: 'POST', body: JSON.stringify({}), headers: { Origin: origin, 'X-Requested-With': 'MRSoftware',
      'Content-Type': 'application/json', Cookie: '__Host-mr-platform-cms=cms-fixture-token' },
  }), env);
  assert.equal(response.status, 403);
  assert.equal(peer.calls.length, 0);
});

test('opens and saves a non-home page document', async () => {
  const { request, peer } = setup();
  const open = await request(post('open', { document: 'contact-page' }), env);
  assert.equal(open.status, 200);
  assert.equal((await open.json()).document, 'contact-page');
  const saved = await request(post('draft', { ...draft, document: 'contact-page' }), env);
  assert.equal(saved.status, 200);
  const read = peer.calls.find(c => c.operation === 'read');
  const write = peer.calls.find(c => c.operation === 'draft');
  assert.equal(read.input.document, 'contact-page');
  assert.equal(write.input.document, 'contact-page');
});

test('offers suggestions and publication only on the homepage, which publication is verified against', async () => {
  const peer = platformFixture(undefined, { canPublish: true });
  const request = withPlatformCms(() => new Response('legacy'), { authy: fakeAuthy, fetcher: peer.fetcher,
    verifyPublication: async () => assert.fail('another page must not reach publication'),
    suggest: async () => assert.fail('another page must not reach the suggester') });
  const home = await (await request(post('open', {}), env)).json();
  assert.equal(home.canPublish, true);
  assert.equal(home.canSuggest, true);
  const contact = await (await request(post('open', { document: 'contact-page' }), env)).json();
  assert.equal(contact.document, 'contact-page');
  assert.equal(contact.canPublish, false);
  assert.equal(contact.canSuggest, false);
  const { revision, version } = await (await request(post('draft', { ...draft, document: 'contact-page' }), env)).json();
  const refused = {
    'publish-preview': { revision, expectedVersion: version, confirmed: true, idempotencyKey: 'fixture-publish-0001' },
    'publish-status': { revision },
    suggest: { expectedVersion: version, locale: 'da', module: 'hero', description: 'Gør introen kortere' },
  };
  for (const [operation, input] of Object.entries(refused)) {
    const response = await request(post(operation, { context, document: 'contact-page', ...input }), env);
    assert.equal(response.status, 404, operation);
  }
  assert.deepEqual(peer.calls.map(call => call.operation),
    ['sites', 'read', 'sites', 'read', 'sites', 'draft', 'sites', 'sites', 'sites']);
});

test('refuses a stale tab for both a sibling installation and a different organization', async () => {
  const { request, peer } = setup();
  for (const change of [{ PLATFORM_CMS_INSTALLATION_ID: otherInstallation },
    { PLATFORM_CMS_ORGANIZATION_ID: '22222222-2222-4222-8222-222222222202' }]) {
    const response = await request(post('draft', draft), { ...env, ...change });
    assert.equal(response.status, 409);
    assert.deepEqual(await response.json(), { error: { code: 'stale_installation' } });
  }
  assert.equal(peer.calls.length, 0);
  peer.switch({ ...target, installationId: otherInstallation });
  assert.equal((await request(post('open', {}), env)).status, 403);
  assert.deepEqual(peer.calls.map(call => call.operation), ['sites']);
});

test('keeps the existing CMS and its cookie separate and fails closed before forwarding', async () => {
  const { request, peer } = setup();
  assert.equal((await request(post('open', {}, { Cookie: '__Host-mr-backoffice=cms-fixture-token' }), env)).status, 401);
  assert.equal((await request(post('draft', draft, { ...signed, Origin: 'https://outside.example' }), env)).status, 403);
  assert.equal((await request(post('open', {}, signed, 'https://demos.mrsoftware.dk'), env)).status, 404);
  assert.equal((await request(post('open', {}), { ...env, PLATFORM_CMS_AUTHY_CLIENT_ID: env.AUTHY_CLIENT_ID })).status, 503);
  assert.equal((await request(post('open', {}), { ...env, PLATFORM_CMS_ENABLED: 'false' })).status, 404);
  assert.equal(peer.calls.length, 0);
  const login = await request(new Request(origin + pilotPage, { headers: { Accept: 'text/html' } }), env);
  assert.match(login.headers.get('Location'), /^\/auth\/platform-cms\/sign-in\?/);
  const started = await request(new Request(origin + login.headers.get('Location')), env);
  assert.equal(new URL(started.headers.get('Location')).searchParams.get('redirect_uri'), origin + '/auth/platform-cms/callback');
  assert.match(started.headers.get('Set-Cookie'), /^__Host-mr-platform-cms-login=/);
  assert.equal(await (await request(new Request(origin + '/backoffice/cms/'), env)).text(), 'legacy');
});

test('reports excessive local or upstream request bodies without relabelling them as ordinary validation', async () => {
  const { request, peer } = setup();
  const response = await request(post('draft', { ...draft, padding: 'x'.repeat(65_536) }), env);
  assert.equal(response.status, 413);
  assert.deepEqual(await response.json(), { error: { code: 'request_too_large' } });
  assert.equal(peer.calls.length, 0);
  const wrapped = withPlatformCms(() => new Response('legacy'), { authy: fakeAuthy,
    fetcher: async () => Response.json({ error: { code: 'invalid_request' } }, { status: 413 }) });
  const denied = await wrapped(post('draft', draft), env);
  assert.equal(denied.status, 413);
  assert.deepEqual(await denied.json(), { error: { code: 'request_too_large' } });
});

test('the namespaced Authy browser flow exchanges its code and logs out at its own callback', async () => {
  const calls = [];
  const authy = { ...fakeAuthy, redeem: async grant => {
    calls.push(grant);
    return Response.json({ token_type: 'Bearer', access_token: 'cms-fixture-token', refresh_token: 'r'.repeat(43), expires_in: 300 });
  } };
  const path = '/auth/platform-cms';
  const callback = `${origin}${path}/callback`;
  const worker = withPlatformCms(() => new Response('legacy'), { authy });
  const start = await worker(new Request(origin + path + '/sign-in'), env);
  const authorization = new URL(start.headers.get('Location'));
  assert.equal(authorization.searchParams.get('redirect_uri'), callback);
  const [cookie] = start.headers.get('Set-Cookie').split(';');
  const finish = await worker(new Request(callback + '?' + new URLSearchParams({
    code: 'c'.repeat(43), state: authorization.searchParams.get('state')
  }), { headers: { Cookie: cookie } }), env);
  assert.equal(finish.status, 303);
  assert.equal(calls[0].redirect_uri, callback);
  assert.match(finish.headers.get('Set-Cookie'), /__Host-mr-platform-cms=cms-fixture-token/);
  const logout = await worker(new Request(origin + path + '/sign-out', { method: 'POST', headers: { Origin: origin } }), env);
  assert.equal(new URL(logout.headers.get('Location')).searchParams.get('post_logout_redirect_uri'), callback);
});
