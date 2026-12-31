import test from 'node:test';
import assert from 'node:assert/strict';
import { withRoomTextCms, roomCmsClient, roomCmsOrigin, roomInstallationId, roomOwnerId, roomShopLegacyOrigin } from '../cms/platform-cms.mjs';
import { authyClientId, fakeAuthy, fixtureOwner, fixtureRevision, otherInstallation, target as oldTarget } from './helpers/platform-cms-fixture.mjs';

const version = 'dff828e197c75e55bfe0280a8f771ae709afad1cc8ea84fe6bc81cd043a27c63';
const target = { ...oldTarget, applicationId: 'shoppy', organizationId: '1f6cd8b0-dff1-4f38-94b0-073cc61c93eb', installationId: roomInstallationId };
const context = { ...target, catalogueVersion: version };
const backendOrigin = 'https://ca-the-room-cms-prod.internal.fixture.swedencentral.azurecontainerapps.io';
const roomAuthy = { ...fakeAuthy, validate: async (token, config) => token === 'cms-fixture-token' && config.clientId === roomCmsClient ? { sub: roomOwnerId } : null };
const env = { BACKOFFICE_HOST: new URL(roomCmsOrigin).host, PLATFORM_CMS_ENABLED: 'true', ROOM_CMS_BROWSER: 'true',
  AUTHY_CLIENT_ID: '07f7a70a-bb65-47a9-9bb1-267d20a82461', ROOM_CMS_OWNER_OBJECT_ID: roomOwnerId,
  PLATFORM_CMS_AUTHY_CLIENT_ID: roomCmsClient, PLATFORM_CMS_ORGANIZATION_ID: target.organizationId,
  PLATFORM_CMS_INSTALLATION_ID: target.installationId, PLATFORM_CMS_CATALOGUE_VERSION: version };
const signed = { Cookie: '__Host-room-cms=cms-fixture-token' };
const field = 'cms_2b3zvb6f';
const asset = 'ast_' + 'a'.repeat(64);
function post(operation, body, headers = signed, requestOrigin = roomCmsOrigin) {
  return new Request(requestOrigin + '/api/cms/room/' + operation, {
    method: 'POST', body: JSON.stringify(body), headers: { Origin: requestOrigin, 'X-Requested-With': 'MRSoftware',
      'Content-Type': 'application/json', ...headers },
  });
}
function setup(authy = roomAuthy, { permissions = ['read', 'edit'], translate, proposal, review, sites = () => {} } = {}) {
  const calls = [];
  let active = target;
  let revision = null;
  let content = null;
  const handler = withRoomTextCms(() => new Response(null, {status:404}), { authy, backendOrigin, fetcher: async (url, request) => {
    assert.equal(url.origin, backendOrigin);
    assert.equal(request.redirect, 'manual');
    assert.equal(request.headers.Authorization, 'Bearer cms-fixture-token');
    const operation = url.pathname.split('/').at(-1);
    const input = JSON.parse(request.body);
    calls.push({ operation, input });
    if (operation === 'sites') sites();
    if (operation === 'sites') return Response.json({ sites: [{ target: active, domains: [new URL(roomShopLegacyOrigin).host],
      catalogueVersion: version, permissions }] });
    // The CMS reads translate strictly: from, to and texts, and nothing that names a draft.
    if (operation === 'translate') return translate(input, request);
    if (operation === 'room-locale-proposal') return proposal(input, request);
    if (operation.startsWith('room-locale-review-')) return review(operation, input, request);
    if (operation === 'room-modules-read') return Response.json({version:null,draft:null,publishedRevision:null,canRollback:false});
    if (operation === 'room-media-list') return Response.json({assetIds:[asset], assets:[{assetId:asset, type:'image/webp', path:'/srv/private'}]});
    if (operation === 'room-media-preview') return input.assetId === asset
      ? new Response('picture', {headers:{'content-type':'image/webp'}}) : Response.json({error:{code:'not_found'}}, {status:404});
    if (['room-modules-draft', 'room-modules-publish', 'room-modules-rollback'].includes(operation)) return Response.json({version:fixtureRevision});
    assert.deepEqual(input.target, target);
    assert.equal(input.document, 'page-room-home');
    if (operation === 'read') return Response.json({ catalogueVersion: version, draft: content && { content }, version: revision });
    if (operation === 'draft') {
      content = input.content;
      revision = fixtureRevision;
      return Response.json({ revision, version: revision, publishedRevision: null });
    }
    if (operation === 'preview') return Response.json({ revision, catalogueVersion: version,
      locales: [{ locale: 'da', proposed: content.da.fields }, { locale: 'en', proposed: content.en.fields }] });
    if (operation === 'publish-room' || operation === 'rollback-room') return Response.json({
      version: fixtureRevision, revision: input.revision, publishedRevision: input.revision, draftLeak: 'Privat kladde fra The Room',
    });
    assert.fail('Unexpected upstream operation ' + operation);
  } });
  return { handler, calls, setActive(value) { active = value; } };
}

const editorId = 'aaaaaaa1-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const editorRole = { org: target.organizationId, role: 'employee' };
const editor = { sub: editorId, authy_roles: [editorRole] };
const editorAuthy = {
  ...roomAuthy,
  validate: async (token, config) => await roomAuthy.validate(token, config) ? editor : null,
  redeem: async () => Response.json({ token_type: 'Bearer', access_token: 'cms-fixture-token',
    refresh_token: 'r'.repeat(43), expires_in: 300 }),
};
const withRoles = (...authy_roles) => ({ ...editorAuthy, validate: async () => ({ ...editor, authy_roles }) });

async function callback(handler, settings) {
  const start = await handler(new Request(roomCmsOrigin + '/auth/room-cms/sign-in?return=%2Fcms%2F'), settings);
  assert.equal(start.status, 303);
  const state = new URL(start.headers.get('Location')).searchParams.get('state');
  return handler(new Request(roomCmsOrigin + '/auth/room-cms/callback?' +
    new URLSearchParams({ state, code: 'cms-fixture-authorization-code' }), {
    headers: { Cookie: start.headers.getSetCookie()[0].split(';')[0] },
  }), settings);
}

test('a Room employee signs in and can reopen a saved draft, but cannot publish or review languages', async () => {
  // Even an overbroad response from the site directory cannot turn an employee into a publisher.
  const { handler, calls } = setup(editorAuthy, { permissions: ['read', 'edit', 'publish'] });
  const login = await callback(handler, env);
  assert.equal(login.status, 303);
  assert.equal(login.headers.get('Location'), '/cms/');
  const session = { Cookie: login.headers.getSetCookie().find(value => value.startsWith('__Host-room-cms=')).split(';')[0] };
  const request = (op, body) => handler(post(op, body, session), env);
  const info = await (await request('open', {})).json();
  assert.equal(info.canEdit, true);
  assert.equal(info.canPublish, false);
  assert.equal(info.canReviewLocales, false);
  const content = { schemaVersion: 'v2', catalogueVersion: version,
    da: { fields: { [field]: { kind: 'plain', text: 'Min kladde' } } }, en: { fields: {} } };
  assert.equal((await request('draft', { context, content, expectedVersion: null, idempotencyKey: 'fixture-editor' })).status, 200);
  assert.deepEqual((await (await request('open', {})).json()).record.draft.content, content);
  const document = 'page-room-home';
  assert.equal((await request('room-modules-read', { context, document })).status, 200);
  assert.equal((await request('room-modules-draft', { context, document, expectedVersion: null, blocks: [] })).status, 200);
  const before = calls.length;
  for (const op of ['publish-room', 'rollback-room', 'room-modules-publish', 'room-modules-rollback',
    'locale-proposal', 'locale-review-read', 'locale-review-edit', 'locale-review-record']) {
    assert.equal((await request(op, { context, document, expectedVersion: fixtureRevision, revision: fixtureRevision,
      confirmed: true, idempotencyKey: 'fixture-publish' })).status, 403, op);
  }
  assert.equal(calls.length, before);
  const refresh = () => new Request(roomCmsOrigin + '/auth/room-cms/refresh', { method: 'POST',
    headers: { Origin: roomCmsOrigin, 'X-Requested-With': 'MRSoftware', Cookie: '__Host-room-cms-refresh=' + 'r'.repeat(43) } });
  assert.equal((await handler(refresh(), env)).status, 204);
  // Authy leaves the shop's role out of the next token once the app or the membership is taken away.
  const without = setup(withRoles()).handler;
  assert.equal((await without(post('open', {}, session), env)).status, 401);
  const removed = await without(refresh(), env);
  assert.equal(removed.status, 403);
  assert.deepEqual(removed.headers.getSetCookie().map(value => value.split(';')[0]).sort(),
    ['__Host-room-cms-refresh=', '__Host-room-cms=']);
  for (const header of removed.headers.getSetCookie()) assert.match(header, /Max-Age=0$/);
});

test('a Room administrator publishes and rolls back, while private language reviews stay with the owner', async () => {
  const { handler, calls } = setup(withRoles({ ...editorRole, role: 'admin' }), { permissions: ['read', 'edit', 'publish'] });
  assert.equal((await callback(handler, env)).status, 303);
  const request = (op, body) => handler(post(op, body), env);
  const info = await (await request('open', {})).json();
  assert.equal(info.canEdit, true);
  assert.equal(info.canPublish, true);
  assert.equal(info.canReviewLocales, false);
  const document = 'page-room-home';
  const release = { context, document, expectedVersion: fixtureRevision, revision: fixtureRevision, confirmed: true, idempotencyKey: 'fixture-publish' };
  for (const op of ['publish-room', 'rollback-room', 'room-modules-publish', 'room-modules-rollback']) {
    const response = await request(op, { ...release, ...(op === 'rollback-room' && { expectedPublishedRevision: otherInstallation }) });
    assert.equal(response.status, 200, op);
    assert.equal(calls.at(-1).operation, op);
  }
  const before = calls.length;
  for (const op of ['locale-proposal', 'locale-review-read', 'locale-review-edit', 'locale-review-record'])
    assert.equal((await request(op, release)).status, 403, op);
  assert.equal(calls.length, before);
});

test('Room distinguishes a signed-in but unauthorized account from Authy unavailability', async () => {
  const { handler } = setup(withRoles());
  const denied = await callback(handler, env);
  assert.equal(denied.status, 403);
  assert.match(await denied.text(), /No access to HER NORDIC CMS/);
  assert.deepEqual(denied.headers.getSetCookie().map(value => value.split(';')[0]).sort(),
    ['__Host-room-cms-login=', '__Host-room-cms-refresh=', '__Host-room-cms=']);
  for (const failure of [{ redeem: async () => { throw Error('unavailable'); } }, { validate: async () => null }]) {
    const unavailable = await callback(setup({ ...editorAuthy, ...failure }).handler, env);
    assert.equal(unavailable.status, 503);
    assert.deepEqual(unavailable.headers.getSetCookie().map(value => value.split(';')[0]), ['__Host-room-cms-login=']);
    assert.match(await unavailable.text(), /Authy could not be reached/);
  }
});

test('a denied account can sign out through the configured Authy server', async () => {
  const server = 'https://authy.example.test';
  const { handler } = setup({ ...withRoles(), server });
  const denied = await callback(handler, env);
  assert.equal(denied.status, 403);
  assert.equal(denied.headers.get('Content-Security-Policy').split('; ').find(rule => rule.startsWith('form-action')),
    "form-action 'self' " + server);
  const signOut = await handler(new Request(roomCmsOrigin + '/auth/room-cms/sign-out',
    { method: 'POST', headers: { Origin: roomCmsOrigin } }), env);
  assert.equal(signOut.status, 303);
  assert.equal(new URL(signOut.headers.get('Location')).origin, server);
});

test('only current organization-wide staff roles for the shop give access to the Room', async () => {
  for (const identity of [{ ...editor, authy_kind: 'public' }, { sub: editorId }, { ...editor, authy_roles: 'admin' },
    ...['employee', 'admin'].flatMap(role => [{ ...editorRole, role, org: oldTarget.organizationId }, { ...editorRole, role, filial: fixtureOwner }]),
    { ...editorRole, role: 'dispatcher' }].map(item => item.role ? { ...editor, authy_roles: [item] } : item)) {
    const { handler, calls } = setup({ ...editorAuthy, validate: async () => identity });
    assert.equal((await callback(handler, env)).status, 403);
    assert.equal((await handler(post('open', {}), env)).status, 401);
    assert.equal(calls.length, 0);
  }
  const inactive = setup({ ...editorAuthy, active: async () => false });
  assert.equal((await inactive.handler(post('open', {}), env)).status, 401);
  assert.equal(inactive.calls.length, 0);
  // The CMS service has the last word: without its permissions an administrator neither saves nor publishes.
  const admin = setup(withRoles({ ...editorRole, role: 'admin' }), { permissions: ['read'] });
  const info = await (await admin.handler(post('open', {}), env)).json();
  assert.deepEqual([info.canEdit, info.canPublish], [false, false]);
  assert.equal((await admin.handler(post('draft', { context }), env)).status, 403);
  assert.equal((await admin.handler(post('publish-room', { context }), env)).status, 403);
  const owner = await (await setup(roomAuthy, { permissions: ['read', 'edit', 'publish'] }).handler(post('open', {}), env)).json();
  assert.equal(owner.canPublish, true);
  assert.equal(owner.canReviewLocales, true);
});

test('Room browser path saves and reopens its own revision, without offering publication', async () => {
  const { handler, calls } = setup();
  const first = await handler(post('open', {}), env);
  assert.equal(first.status, 200);
  assert.equal(first.headers.get('Cache-Control'), 'private, no-store');
  const opened = await first.json();
  assert.deepEqual(opened.context, context);
  assert.equal(opened.canPublish, false);
  assert.equal(opened.canSuggest, false);
  const local = text => ({ fields: { [field]: { kind: 'plain', text } } });
  const content = { schemaVersion: 'v2', catalogueVersion: version, da: local('Kladde'), en: local('Draft') };
  const draft = await handler(post('draft', { context, content, expectedVersion: null, idempotencyKey: 'fixture-room-draft' }), env);
  assert.equal(draft.status, 200);
  const { revision } = await draft.json();
  const reopened = await handler(post('open', {}), env);
  assert.deepEqual((await reopened.json()).record.draft.content, content);
  const preview = await handler(post('preview', { context, revision }), env);
  assert.deepEqual((await preview.json()).locales.map(row => row.proposed[field].text), ['Kladde', 'Draft']);
  for (const operation of ['publish-preview', 'publish-status', 'suggest']) {
    assert.equal((await handler(post(operation, { context, revision }), env)).status, 404);
  }
  assert.deepEqual(calls.map(call => call.operation), ['sites', 'read', 'sites', 'draft', 'sites', 'read', 'sites', 'preview']);
});

test('keeps The Room on its own page when the shared editor asks for another document', async () => {
  const { handler, calls } = setup();
  for (const document of ['home-page', 'about-page', 'page-room-home']) {
    const opened = await handler(post('open', { document }), env);
    assert.equal(opened.status, 200);
    assert.equal((await opened.json()).document, 'page-room-home');
  }
  assert.deepEqual(calls.map(call => call.operation), ['sites', 'read', 'sites', 'read', 'sites', 'read']);
});

test('rejects website cookies and scopes, wrong owner, callbacks and client reuse before forwarding', async () => {
  const { handler, calls } = setup();
  const other = setup({ ...fakeAuthy, validate: async () => ({ sub: otherInstallation }) });
  assert.equal((await other.handler(post('open', {}), env)).status, 401);
  assert.equal(other.calls.length, 0);
  assert.equal((await handler(post('open', {}, { Cookie: '__Host-mr-platform-cms=cms-fixture-token' }), env)).status, 401);
  assert.equal((await handler(post('open', {}, signed, 'https://cms.mrsoftware.dk'), env)).status, 404);
  assert.equal((await handler(post('draft', { context: { ...context, installationId: otherInstallation } }), env)).status, 409);
  for (const update of [{ ROOM_CMS_BROWSER: 'false' }, { PLATFORM_CMS_ORGANIZATION_ID: oldTarget.organizationId },
    { PLATFORM_CMS_AUTHY_CLIENT_ID: env.AUTHY_CLIENT_ID }, { PLATFORM_CMS_AUTHY_CLIENT_ID: authyClientId },
    { PLATFORM_CMS_AUTHY_CLIENT_ID: '26b7b4ea-66c9-4bd4-9c8d-54c93a12f0be' },
    { PLATFORM_CMS_INSTALLATION_ID: otherInstallation }, { ROOM_CMS_OWNER_OBJECT_ID: fixtureOwner }]) {
    assert.equal((await handler(post('open', {}), { ...env, ...update })).status, 503);
  }
  assert.equal(calls.length, 0);
  for (const refused of ['https://api.mrsoftware.dk',
    'https://ca-the-room-cms-prod.fixture.swedencentral.azurecontainerapps.io',
    'https://ca-platform-cms-prod.internal.fixture.swedencentral.azurecontainerapps.io',
    'https://ca-the-room-cms-prod.internal.fixture.example.swedencentral.azurecontainerapps.io',
    'http://ca-the-room-cms-prod.internal.fixture.swedencentral.azurecontainerapps.io']) {
    assert.throws(() => withRoomTextCms(() => {}, { backendOrigin: refused }), /dedicated private Azure CMS origin/);
  }
  assert.doesNotThrow(() => withRoomTextCms(() => {}, {
    backendOrigin: 'https://ca-the-room-cms-prod.internal.example-1a2b3c4d.swedencentral.azurecontainerapps.io',
  }));
  const login = await handler(new Request(roomCmsOrigin + '/auth/room-cms/sign-in'), env);
  const url = new URL(login.headers.get('Location'));
  assert.equal(url.searchParams.get('redirect_uri'), roomCmsOrigin + '/auth/room-cms/callback');
  assert.match(login.headers.get('Set-Cookie'), /^__Host-room-cms-login=/);
});

test('the public projection is outside the signed-in Room API', async () => {
  const { handler, calls } = setup();
  const response = await handler(new Request(roomCmsOrigin + '/api/cms/room-published'), env);
  assert.equal(response.status, 404);
  assert.equal(calls.length, 0);
});

test('the Room owner publishes and rolls back the saved text without the homepage publisher', async () => {
  const revision = fixtureRevision;
  const previous = '44444444-4444-4444-8444-444444444401';
  const expectedVersion = '33333333-3333-4333-8333-333333333301';
  const publishBody = { context, document: 'page-room-home', revision, expectedVersion, idempotencyKey: 'room-publish-key', confirmed: true };
  const denied = setup();
  assert.equal((await denied.handler(post('publish-room', publishBody), env)).status, 403);
  assert.deepEqual(denied.calls.map(call => call.operation), ['sites']);

  const { handler, calls } = setup(roomAuthy, { permissions: ['read', 'edit', 'publish'] });
  const opened = await (await handler(post('open', {}), env)).json();
  assert.equal(opened.canPublish, true);
  assert.equal(opened.canSuggest, false);
  assert.equal((await handler(post('publish-room', { ...publishBody, confirmed: false }), env)).status, 400);
  assert.equal((await handler(post('rollback-room', publishBody), env)).status, 400);
  assert.equal((await handler(post('rollback-room', { ...publishBody, expectedPublishedRevision: revision }), env)).status, 400);

  const published = await handler(post('publish-room', publishBody), env);
  assert.equal(published.status, 200);
  assert.deepEqual(await published.json(), { version: fixtureRevision, revision, publishedRevision: revision });
  assert.deepEqual(calls.find(call => call.operation === 'publish-room').input, {
    target, document: 'page-room-home', catalogueVersion: version, revision, expectedVersion,
    idempotencyKey: 'room-publish-key', confirmed: true,
  });

  const undo = await handler(post('rollback-room', {
    ...publishBody, revision: previous, expectedPublishedRevision: revision, idempotencyKey: 'room-rollback-key',
  }), env);
  assert.equal(undo.status, 200);
  assert.deepEqual(await undo.json(), { version: fixtureRevision, revision: previous, publishedRevision: previous });
  const rollbackCall = calls.find(call => call.operation === 'rollback-room');
  assert.equal(rollbackCall.input.expectedPublishedRevision, revision);
  assert.equal(rollbackCall.input.revision, previous);
  assert.equal(rollbackCall.input.reason, undefined);
  assert.equal((await handler(post('publish-preview', publishBody), env)).status, 404);
  assert.equal(calls.some(call => call.operation === 'publish-preview' || call.operation === 'suggest'), false);
});

test('the Room owner translates the two text fields between Danish and English through the CMS', async () => {
  let signal;
  const { handler, calls } = setup(roomAuthy, { translate: (input, request) => {
    signal = request.signal;
    return Response.json({ from: input.from, to: input.to, translations: input.texts.map(text => 'EN ' + text) });
  } });
  const asked = { context, document: 'page-room-home', from: 'da', to: 'en', texts: ['Smoothies på lidt plads', 'Frisk frugt'] };
  const response = await handler(post('translate', asked), env);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
  assert.deepEqual(await response.json(), { from: 'da', to: 'en', translations: ['EN Smoothies på lidt plads', 'EN Frisk frugt'] });
  assert.deepEqual(calls.map(call => call.operation), ['sites', 'translate']);
  assert.deepEqual(calls[1].input, { from: 'da', to: 'en', texts: ['Smoothies på lidt plads', 'Frisk frugt'] });
  assert.equal(signal.aborted, false);
  const back = await handler(post('translate', { ...asked, from: 'en', to: 'da', texts: ['Fresh fruit'] }), env);
  assert.equal(back.status, 200);
});

test('refuses other languages, extra texts, readers and stale tabs before Argos is asked', async () => {
  const { handler, calls } = setup(roomAuthy, { translate: () => assert.fail('Argos was asked') });
  for (const body of [
    { from: 'da', to: 'de', texts: ['Hej'] }, { from: 'en', to: 'fr', texts: ['Hello'] },
    { from: 'da', to: 'en', texts: ['Et', 'To', 'Tre'] }, { from: 'da', to: 'en', texts: [] },
    { from: 'da', to: 'en', texts: ['  '] }, { from: 'da', to: 'en', texts: ['x'.repeat(1201)] }, { from: 'da', to: 'en' },
  ]) assert.equal((await handler(post('translate', { context, ...body }), env)).status, 400);
  assert.equal((await handler(post('translate', { context: { ...context, installationId: otherInstallation },
    from: 'da', to: 'en', texts: ['Hej'] }), env)).status, 409);
  const reader = setup(roomAuthy, { permissions: ['read'], translate: () => assert.fail('Argos was asked') });
  assert.equal((await reader.handler(post('translate', { context, from: 'da', to: 'en', texts: ['Hej'] }), env)).status, 403);
  assert.equal(calls.some(call => call.operation === 'translate'), false);
});

test('passes the CMS translation errors on and refuses an answer that does not fit the question', async () => {
  const body = { context, from: 'da', to: 'en', texts: ['Hej', 'Farvel'] };
  const answer = (status, payload) => setup(roomAuthy, { translate: () => Response.json(payload, { status }) }).handler;
  for (const [status, code] of [[504, 'translation_timeout'], [503, 'translation_unavailable'], [404, 'unknown_operation']]) {
    const response = await answer(status, { error: { code } })(post('translate', body), env);
    assert.equal(response.status, status);
    assert.deepEqual(await response.json(), { error: { code } });
  }
  const other = await answer(500, { error: { code: 'internal' } })(post('translate', body), env);
  assert.deepEqual([other.status, (await other.json()).error.code], [503, 'platform_unavailable']);
  for (const payload of [
    { from: 'da', to: 'en', translations: ['Hi'] }, { from: 'da', to: 'de', translations: ['Hallo', 'Tschüss'] },
    { from: 'da', to: 'en', translations: ['Hi', ''] }, { from: 'da', to: 'en', translations: ['Hi', 'x'.repeat(2401)] },
  ]) {
    const response = await answer(200, payload)(post('translate', body), env);
    assert.deepEqual([response.status, (await response.json()).error.code], [503, 'translation_unavailable']);
  }
});

test('one deadline covers sign-in, the site lookup and translate, so Cloudflare never ends the answer first', async t => {
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const body = { context, from: 'da', to: 'en', texts: ['Hej'] };
  // A site lookup that eats the whole budget leaves no time to ask Argos.
  const late = setup(roomAuthy, { sites: () => { now += 94_500; }, translate: () => assert.fail('Argos was asked') });
  const response = await late.handler(post('translate', body), env);
  assert.deepEqual([response.status, (await response.json()).error.code], [504, 'translation_timeout']);
  // A slow lookup shortens the wait for Argos; when that runs out, the editor hears translation_timeout.
  let signal;
  const slow = setup(roomAuthy, { sites: () => { now += 7000; }, translate: (input, request) => {
    signal = request.signal;
    throw new DOMException('The operation timed out.', 'TimeoutError');
  } });
  const timedOut = await slow.handler(post('translate', body), env);
  assert.deepEqual([timedOut.status, (await timedOut.json()).error.code], [504, 'translation_timeout']);
  assert.ok(signal);
});

test('a translation body that stalls past the deadline is a timeout, and a broken body is not', async t => {
  let expire;
  t.mock.method(AbortSignal, 'timeout', () => {
    const limit = new AbortController();
    expire = () => limit.abort(new DOMException('The operation timed out.', 'TimeoutError'));
    return limit.signal;
  });
  const body = { context, from: 'da', to: 'en', texts: ['Hej'] };
  // The headers arrive in time. The body breaks, with or without the deadline running out first.
  const answer = stalls => setup(roomAuthy, { translate: (input, { signal }) => new Response(new ReadableStream({
    pull(stream) {
      if (stalls) expire();
      stream.error(stalls ? signal.reason : new TypeError('connection lost'));
    },
  }, { highWaterMark: 0 }), { headers: { 'Content-Type': 'application/json' } }) }).handler;
  const stalled = await answer(true)(post('translate', body), env);
  assert.deepEqual([stalled.status, (await stalled.json()).error.code], [504, 'translation_timeout']);
  const broken = await answer(false)(post('translate', body), env);
  assert.deepEqual([broken.status, (await broken.json()).error.code], [503, 'platform_unavailable']);
});

test('module drafts require the exact owner context and permission; publishing is separate', async () => {
  const block = { id: fixtureRevision, kind: 'story', da: {heading:'En titel',body:'Tekst'}, en: {heading:'A title',body:'Text'} };
  const draft = { context, document:'page-room-home', expectedVersion:null, blocks:[block] };
  const owner = setup(roomAuthy, { permissions:['read','edit','publish'] });
  assert.equal((await owner.handler(post('room-modules-draft', draft, {}),env)).status,401);
  assert.equal((await owner.handler(post('room-modules-draft', {...draft,context:{...context,installationId:otherInstallation}}),env)).status,409);
  assert.equal((await owner.handler(post('room-modules-draft', {...draft,document:'home-page'}),env)).status,400);
  const reopened = await owner.handler(post('room-modules-read', {context,document:'page-room-home'}),env);
  assert.equal(reopened.status,200);
  assert.equal((await owner.handler(post('room-modules-draft', draft),env)).status,200);
  assert.deepEqual(owner.calls.find(call => call.operation === 'room-modules-draft').input,
    {expectedVersion:null,blocks:[block]});
  assert.equal(owner.calls.filter(call => call.operation === 'room-modules-publish').length,0);
  const publish = { context, document:'page-room-home', expectedVersion:fixtureRevision, revision:fixtureRevision, confirmed:true };
  assert.equal((await setup().handler(post('room-modules-publish', publish),env)).status,403);
  assert.equal((await owner.handler(post('room-modules-publish', {...publish,confirmed:false}),env)).status,400);
  assert.equal((await owner.handler(post('room-modules-publish',publish),env)).status,200);
  assert.equal((await owner.handler(new Request(roomCmsOrigin+'/api/cms/room-modules-published'),env)).status,404);
});

test('the Room owner lists approved media and sees an approved picture as bytes, never as an address', async () => {
  const { handler, calls } = setup(roomAuthy, { permissions:['read'] });
  const bound = { context, document:'page-room-home' };
  const listed = await handler(post('room-media-list', bound), env);
  assert.deepEqual([listed.status, await listed.json()], [200, { assets:[{ assetId:asset, type:'image/webp' }] }]);
  const picture = await handler(post('room-media-preview', { ...bound, assetId:asset }), env);
  assert.deepEqual([picture.status, picture.headers.get('content-type'), picture.headers.get('cache-control'), await picture.text()],
    [200, 'image/webp', 'private, no-store', 'picture']);
  assert.deepEqual(calls.at(-1).input, { assetId:asset });
  const missing = await handler(post('room-media-preview', { ...bound, assetId:'ast_' + 'b'.repeat(64) }), env);
  assert.equal(missing.status, 404);
  const before = calls.filter(call => call.operation === 'room-media-preview').length;
  assert.equal((await handler(post('room-media-preview', { ...bound, assetId:'../read' }), env)).status, 400);
  assert.equal((await handler(post('room-media-preview', { ...bound, assetId:asset }, {}), env)).status, 401);
  assert.equal(calls.filter(call => call.operation === 'room-media-preview').length, before);
});

test('refuses sibling installations reported by the backend before fetching a draft', async () => {
  const { handler, calls, setActive } = setup();
  setActive({ ...target, installationId: otherInstallation });
  const response = await handler(post('open', {}), env);
  assert.equal(response.status, 403);
  assert.deepEqual(calls.map(call => call.operation), ['sites']);
});


const candidateRequest = locale => ({ context, expectedVersion: fixtureRevision, revision: fixtureRevision, locale });
const proposalFixture = input => ({
  reviewOnly: true, reviewRequired: true, document: input.document, locale: input.locale,
  catalogueVersion: input.catalogueVersion, expectedVersion: input.expectedVersion,
  sourceRevision: input.revision, sourceLocale: 'en', provider: 'argos', providerJobId: fixtureRevision,
  requestSha256: 'a'.repeat(64), resultSha256: 'b'.repeat(64),
  fields: ['cms_2b3zvb6f', 'cms_a6d8pmjn'].map(fieldId => ({
    fieldId, sourceDa: 'Dansk kladde', sourceEn: 'English draft', sourceSha256: 'c'.repeat(64),
    proposal: '<untrusted machine proposal>',
  })),
});

test('owner-only Room proposal uses exact version/revision and source-bound backend result, no write', async () => {
  const { handler, calls } = setup(roomAuthy, { proposal: input => Response.json(proposalFixture(input)) });
  for (const locale of ['sv', 'nb', 'de', 'fi', 'nl']) {
    const reply = await handler(post('locale-proposal', candidateRequest(locale)), env);
    assert.equal(reply.status, 200);
    assert.equal(reply.headers.get('Cache-Control'), 'private, no-store');
    assert.match(reply.headers.get('X-Robots-Tag'), /noindex/);
    const input = calls.at(-1).input;
    assert.deepEqual(input, { target, document: 'page-room-home', catalogueVersion: version,
      expectedVersion: fixtureRevision, revision: fixtureRevision, locale });
    assert.deepEqual(await reply.json(), proposalFixture(input));
  }
  assert.deepEqual(calls.map(call => call.operation), Array(5).fill(['sites', 'room-locale-proposal']).flat());
  for (const body of [candidateRequest('da'), candidateRequest('en'), candidateRequest('no'),
    { ...candidateRequest('sv'), texts: ['forged source'] }, { ...candidateRequest('sv'), providerJobId: fixtureRevision },
    { ...candidateRequest('sv'), document: 'page-room-mint' }, { ...candidateRequest('sv'), revision: null }]) {
    const rejected = await handler(post('locale-proposal', body), env);
    assert.equal(rejected.status, 400);
  }
  assert.equal(calls.filter(call => call.operation === 'room-locale-proposal').length, 5);
  assert.equal((await handler(post('locale-proposal', candidateRequest('sv'), {}), env)).status, 401);
  assert.equal((await handler(post('locale-proposal', candidateRequest('sv'), signed, 'https://cms.mrsoftware.dk'), env)).status, 404);
  assert.equal((await handler(post('locale-proposal', { ...candidateRequest('sv'),
    context: { ...context, installationId: otherInstallation } }), env)).status, 409);
  const readonly = setup(roomAuthy, { permissions: ['read'] });
  assert.equal((await readonly.handler(post('locale-proposal', candidateRequest('sv')), env)).status, 403);
  const other = setup({ ...fakeAuthy, validate: async () => ({ sub: otherInstallation }) });
  assert.equal((await other.handler(post('locale-proposal', candidateRequest('sv')), env)).status, 401);
  assert.equal(other.calls.length, 0);
});

test('owner proposal broker rejects unbound, leaked or malformed responses and preserves backend conflict', async () => {
  for (const mutate of [
    result => ({...result, reviewOnly:false}),
    result => ({...result, sourceRevision:otherInstallation}),
    result => ({...result, locale:'en'}),
    result => ({...result, internalTrace:'hidden'}),
    result => ({...result, requestSha256:[result.requestSha256]}),
    result => ({...result, fields:[result.fields[0], result.fields[0]]}),
    result => ({...result, fields:[{...result.fields[0], fieldId:'cms_unscoped'}, result.fields[1]]}),
    result => ({...result, fields:[{...result.fields[0], proposal:'x'.repeat(1201)}, result.fields[1]]}),
  ]) {
    const { handler } = setup(roomAuthy,{proposal:input=>Response.json(mutate(proposalFixture(input)))});
    const reply = await handler(post('locale-proposal', candidateRequest('sv')), env);
    assert.equal(reply.status,503);
    assert.deepEqual(await reply.json(),{error:{code:'translation_unavailable'}});
  }
  const {handler} = setup(roomAuthy,{proposal:()=>Response.json({error:{code:'stale_revision'}},{status:409})});
  const reply=await handler(post('locale-proposal',candidateRequest('sv')),env);
  assert.equal(reply.status,409);
  assert.deepEqual(await reply.json(),{error:{code:'stale_revision'}});
});


test('private candidate review broker binds read, record and correction without accepting raw claims', async () => {
  const reviewRevision = '33333333-3333-4333-8333-333333333339';
  const policyVersion = 'a'.repeat(64), rawProposalSha256 = 'b'.repeat(64);
  const fields = ['cms_2b3zvb6f', 'cms_a6d8pmjn'].map(fieldId => ({fieldId, sourceSha256: 'c'.repeat(64), raw: 'Rå text', edited: 'Granskad text'}));
  const content = { sourceVersion: fixtureRevision, sourceRevision: fixtureRevision, catalogueVersion: version, policyVersion,
    locale:'sv', translator:'argos', providerJobId:fixtureRevision, providerRequestSha256:'d'.repeat(64),
    providerResultSha256:'e'.repeat(64), rawProposalSha256, fields };
  const raw = { version:fixtureRevision, draft:{id:reviewRevision, content, actor:'private-owner-id', at:'2026-12-25T10:00:00Z'},
    stale:false, reviewOnly:true, reviewRequired:true };
  const {handler,calls} = setup(roomAuthy,{review:(operation,input) => {
    assert.deepEqual(input.target,target); assert.equal(input.document,'page-room-home');
    assert.equal(input.catalogueVersion,version); assert.equal(input.locale,'sv');
    if (operation === 'room-locale-review-read') return Response.json(raw);
    if (operation === 'room-locale-review-record') assert.deepEqual(input,{target,document:'page-room-home',catalogueVersion:version,
      locale:'sv',expectedVersion:fixtureRevision,revision:fixtureRevision,expectedReviewVersion:null,key:'record-0001'});
    else assert.deepEqual(input,{target,document:'page-room-home',catalogueVersion:version,locale:'sv',
      expectedReviewVersion:fixtureRevision,reviewRevision,key:'edit-0001',edited:{cms_2b3zvb6f:'Korrigerad',cms_a6d8pmjn:'Korrigerad'}});
    return Response.json({version:fixtureRevision,revision:reviewRevision,sourceRevision:fixtureRevision});
  }});
  const common = {context,locale:'sv'};
  const read = await handler(post('locale-review-read',common),env);
  assert.equal(read.status,200); assert.equal(read.headers.get('Cache-Control'),'private, no-store');
  assert.deepEqual(await read.json(),{...raw,draft:{id:reviewRevision,content}});
  const record = {...common,expectedVersion:fixtureRevision,revision:fixtureRevision,expectedReviewVersion:null,key:'record-0001'};
  assert.equal((await handler(post('locale-review-record',record),env)).status,200);
  const edit = {...common,expectedReviewVersion:fixtureRevision,reviewRevision,key:'edit-0001',edited:{cms_2b3zvb6f:'Korrigerad',cms_a6d8pmjn:'Korrigerad'}};
  assert.equal((await handler(post('locale-review-edit',edit),env)).status,200);
  for (const [operation,body] of [['locale-review-record',{...record,providerJobId:fixtureRevision}],
    ['locale-review-edit',{...edit,raw:'forged'}],['locale-review-edit',{...edit,edited:{cms_2b3zvb6f:'Missing other'}}],
    ['locale-review-read',{...common,locale:'da'}]]) assert.equal((await handler(post(operation,body),env)).status,400);
  assert.equal((await handler(post('locale-review-read',{...common,context:{...context,installationId:otherInstallation}}),env)).status,409);
  assert.equal((await handler(post('locale-review-read',common,{}),env)).status,401);
  assert.equal(calls.filter(call=>call.operation.startsWith('room-locale-review-')).length,3);
  const denied=setup(roomAuthy,{permissions:['read'],review:()=>assert.fail('read-only actor reached private review endpoint')});
  assert.equal((await denied.handler(post('locale-review-read',common),env)).status,403);
  const malformed=setup(roomAuthy,{review:()=>Response.json({...raw,draft:{...raw.draft,content:{...content,locale:'de'}}})});
  assert.equal((await malformed.handler(post('locale-review-read',common),env)).status,503);
  const disabled=setup(roomAuthy,{review:()=>Response.json({error:{code:'unknown_operation'}},{status:404})});
  assert.equal((await disabled.handler(post('locale-review-read',common),env)).status,404);
});

test('only the five bilingual labels reach the Room draft and publication is a separate confirmation', async () => {
  const {handler, calls} = setup(roomAuthy, { permissions:['read','edit','publish'] });
  const da = {menuProducts:'Varer', menuUniverse:'Idéer', footerProducts:'Blendere', footerArticles:'Læs mere', footerContact:'Kontakt os'};
  const en = {menuProducts:'Shop', menuUniverse:'Ideas', footerProducts:'Blenders', footerArticles:'Read more', footerContact:'Contact us'};
  const labels = {da, en};
  const draft = {context, document:'page-room-home', expectedVersion:null, blocks:[], labels};
  for (const bad of [null, {da}, {...labels, sv:en}, {da, en:{...en, href:'/checkout'}}, {da, en:{...en, footerContact:'<b>'}}])
    assert.equal((await handler(post('room-modules-draft', {...draft, labels:bad}), env)).status, 400);
  assert.equal(calls.some(call => call.operation === 'room-modules-draft'), false);
  assert.equal((await handler(post('room-modules-draft', draft), env)).status, 200);
  assert.deepEqual(calls.at(-1), {operation:'room-modules-draft', input:{expectedVersion:null, blocks:[], labels}});
  const release = {expectedVersion:fixtureRevision, revision:fixtureRevision, confirmed:true, includesLabels:true};
  assert.equal((await handler(post('room-modules-publish', {context, document:draft.document, ...release}), env)).status, 200);
  assert.deepEqual(calls.at(-1), {operation:'room-modules-publish', input:release});
});

test('rollback checks the previous Room layout against the installed profile before switching', async () => {
  const {readFile} = await import('node:fs/promises');
  const layout = JSON.parse(await readFile(new URL('./fixtures/room-modules-v5.json', import.meta.url)));
  const [article, grid, scene] = layout.blocks;
  const profile = {version:1, site:'the-room', brand:'Example', featuredSku:'ABC', locales:['da','en'],
    theme:{ink:'#123456',muted:'#111111',edge:'#999999',action:'#224466',mint:'#eeffee',surface:'#ffffff'},
    presets:{fresh:'example.webp'}, pages:['home','article','tour'].map(id=>({id,title:id,sections:['modules']})),
    defaults:[{...grid,items:structuredClone(article.items.slice(0,1))},scene]};
  const body = {context, document:layout.document, confirmed:true, includesLabels:true, includesV5:true,
    expectedVersion:fixtureRevision, revision:'88888888-8888-4888-8888-888888888888', reviewedRevision:fixtureRevision};
  const review = {version:body.expectedVersion, publishedRevision:body.revision, previous:layout};
  const writes = [];
  const handler = withRoomTextCms(() => new Response(null, {status:404}), {authy:roomAuthy, backendOrigin,
    fetcher:async (url, req) => {
      const op = url.pathname.split('/').at(-1);
      if (op === 'sites') return Response.json({sites:[{target, domains:[new URL(roomShopLegacyOrigin).host],
        catalogueVersion:version, permissions:['read','edit','publish']}]});
      if (op === 'site') {
        assert.deepEqual(req.headers, {Accept:'application/json'});
        return Response.json(profile);
      }
      if (op === 'room-modules-read') {
        assert.deepEqual(JSON.parse(req.body), {reviewRollback:true});
        return Response.json(review);
      }
      assert.equal(op, 'room-modules-rollback');
      writes.push(JSON.parse(req.body));
      return Response.json({ok:true});
    }});
  const undo = async (input = body) => (await handler(post('room-modules-rollback', input), env)).status;
  article.items[0].image.preset = 'removed';
  assert.equal(await undo(), 400);
  article.items[0].image.preset = 'fresh';
  assert.equal(await undo({...body, expectedVersion:body.revision}), 409);
  assert.equal(await undo({...body, revision:fixtureRevision}), 409);
  delete review.previous;
  assert.equal(await undo(), 409);
  assert.equal(writes.length, 0);
  review.previous = layout;
  assert.equal(await undo(), 200);
  assert.equal(writes[0].reviewedRevision, layout.revision);
  review.previous = null;
  assert.equal(await undo(), 200);
  assert.equal(await undo({...body, includesV5:false}), 200);
  for (const write of writes.slice(1)) assert.equal(Object.hasOwn(write, 'reviewedRevision'), false);
});
