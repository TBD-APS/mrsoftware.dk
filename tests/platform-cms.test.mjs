import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { withPlatformCms, pilotPage } from '../cms/platform-cms.mjs';
import { buildAzureHomeCatalogue } from '../tools/platform-azure-home-catalogue.mjs';
import { catalogueVersion, context, fakeAuthy, fixtureOwner, field, otherInstallation, platformFixture, settings, target } from './helpers/platform-cms-fixture.mjs';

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

function setup(authy = fakeAuthy) {
  const peer = platformFixture();
  return { request: withPlatformCms(() => new Response('legacy'), { ownerSubject: fixtureOwner, authy, fetcher: peer.fetcher }), peer };
}

test('the default corporate fence cannot be replaced by an organization admin grant', async () => {
  const peer = platformFixture();
  const request = withPlatformCms(() => new Response('legacy'), { authy: fakeAuthy, fetcher: peer.fetcher });
  assert.equal((await request(post('open', {}), env)).status, 401);
  assert.deepEqual(peer.calls, []);
});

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

test('suggests, publishes and verifies the homepage, and refuses all three for any other page', async () => {
  // Every document reads the homepage fields, so only the document key separates the two outcomes.
  const source = JSON.parse(await readFile(new URL('../tools/azure-homepage-content.json', import.meta.url), 'utf8'));
  const peer = platformFixture(buildAzureHomeCatalogue(source).documents['home-page'].fields, { canPublish: true });
  const suggested = [], verified = [];
  const request = withPlatformCms(() => new Response('legacy'), { ownerSubject: fixtureOwner, authy: fakeAuthy, fetcher: peer.fetcher,
    suggest: async input => { suggested.push(input); return { changes: [] }; },
    verifyPublication: async revision => { verified.push(revision); return true; } });
  const flow = async page => {
    const openResponse = await request(post('open', { document: page }), env);
    assert.equal(openResponse.status, 200);
    const opened = await openResponse.json();
    const draftResponse = await request(post('draft', { ...draft, document: page }), env);
    assert.equal(draftResponse.status, 200);
    const { revision, version } = await draftResponse.json();
    const suggestion = await request(post('suggest', { context, document: page, expectedVersion: version,
      locale: 'da', module: 'hero', description: 'Gør introen kortere' }), env);
    const publication = await request(post('publish-preview', { context, document: page, revision, expectedVersion: version,
      confirmed: true, idempotencyKey: 'fixture-publish-0001' }), env);
    const confirmation = await request(post('publish-status', { context, document: page, revision }), env);
    return { opened, revision, statuses: [suggestion.status, publication.status, confirmation.status],
      live: confirmation.ok ? (await confirmation.json()).live : undefined };
  };

  const home = await flow('home-page');
  assert.equal(home.opened.canSuggest, true);
  assert.equal(home.opened.canPublish, true);
  assert.deepEqual(home.statuses, [200, 200, 200]);
  assert.equal(home.live, true);
  assert.deepEqual(suggested.map(input => [input.locale, input.module]), [['da', 'hero']]);
  assert.deepEqual(verified, [home.revision]);

  const contact = await flow('contact-page');
  assert.equal(contact.opened.canSuggest, false);
  assert.equal(contact.opened.canPublish, false);
  assert.deepEqual(contact.statuses, [404, 404, 404]);
  assert.equal(suggested.length, 1);
  assert.equal(verified.length, 1);
  assert.deepEqual(peer.calls.filter(call => call.operation !== 'sites').map(call => call.operation + ':' + call.input.document), [
    'read:home-page', 'draft:home-page', 'read:home-page', 'publish-preview:home-page', 'read:home-page',
    'read:contact-page', 'draft:contact-page',
  ]);
  assert.equal((await request(post('publish-room', { context, document: 'home-page' }), env)).status, 404);
  assert.equal((await request(post('rollback-room', { context, document: 'home-page' }), env)).status, 404);
  assert.equal(peer.calls.some(call => ['publish-room', 'rollback-room'].includes(call.operation)), false);
});

test('refuses a stale tab for both a sibling installation and a different organization', async () => {
  // An administrator of both organizations, so that only the tab is wrong.
  const otherOrganization = '22222222-2222-4222-8222-222222222202';
  const { request, peer } = setup({ ...fakeAuthy, validate: async (...args) => {
    const identity = await fakeAuthy.validate(...args);
    return identity && { ...identity, authy_roles: [...identity.authy_roles, { org: otherOrganization, role: 'admin' }] };
  } });
  for (const change of [{ PLATFORM_CMS_INSTALLATION_ID: otherInstallation },
    { PLATFORM_CMS_ORGANIZATION_ID: otherOrganization }]) {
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
  const wrapped = withPlatformCms(() => new Response('legacy'), { ownerSubject: fixtureOwner, authy: fakeAuthy,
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
  const worker = withPlatformCms(() => new Response('legacy'), { ownerSubject: fixtureOwner, authy });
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
