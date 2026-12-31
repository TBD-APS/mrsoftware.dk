import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { editorialFormatTypes, formattedEditorialHtml, safeEditorialHref, validEditorialFormatting } from '../cms/editorial-formatting.mjs';
import { escapeHtml } from '../js/linking.js';
import { readHeroDom } from './helpers/editorial-hero-dom.mjs';
import { startEditorialRuntime, backoffice, company, editorialDocument as document, baselineHero as baseline, withHeroHeading as withHeading, signedIn, subjects, editorialMcpClientId } from './helpers/editorial-runtime.mjs';

async function startWorkers(t, options) { return startEditorialRuntime(t, options); }

test('typed body blocks render through the safe mark and link allowlist', () => {
  const text = 'Title First Second Read & learn & share';
  const value = { version: 2, lines: [
    { kind: 'heading', text: 'Title', marks: [], links: [] },
    { kind: 'numbered', text: 'First', marks: [], links: [] },
    { kind: 'numbered', text: 'Second', marks: [], links: [] },
    { kind: 'paragraph', text: 'Read & learn & share', marks: [[7, 12, 'strong']], links: [[0, 20, '/contact/']] },
  ] };
  assert.equal(validEditorialFormatting(text, value), true);
  assert.equal(validEditorialFormatting(text, value, editorialFormatTypes.description), false);
  assert.equal(validEditorialFormatting('Wrong content', value), false);
  assert.equal(formattedEditorialHtml(text, value, escapeHtml), '<h3>Title</h3><ol><li>First</li><li>Second</li></ol><p><a href="/contact/">Read &amp; <strong>learn</strong> &amp; share</a></p>');
  for (const href of ['javascript:synthetic', 'data:text/plain,synthetic', '//wrong.test', '/\\wrong.test', 'https://name:password@wrong.test/', 'http://wrong.test']) {
    assert.equal(safeEditorialHref(href), false, href);
    const unsafe = structuredClone(value);
    unsafe.lines[3].links[0][2] = href;
    assert.equal(formattedEditorialHtml(text, unsafe, escapeHtml), 'Title First Second Read &amp; learn &amp; share');
  }
  assert.equal(safeEditorialHref('https://example.test/guide'), true);
  assert.equal(safeEditorialHref('#guide'), true);
  assert.equal(formattedEditorialHtml('Legacy', [[0, 6, 'em']], escapeHtml), '<em>Legacy</em>');
});

test('formatting and change briefs use private, separately scoped draft writes', { timeout: 30000 }, async t => {
  const { workers, issueJwt } = await startWorkers(t);
  const [editor, publisher] = await Promise.all([issueJwt('site-editor'), issueJwt('site-publisher')]);
  const authoring = workers.get('authoring');
  const website = workers.get('reader-a');
  const story = { ...document, entry: 'workslip-case' };
  const post = (action, body, jwt = editor, headers = {}) => authoring.fetch(backoffice + '/api/cms/v1/' + action, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'MRSoftware', ...signedIn(jwt), ...headers },
    body: JSON.stringify(body),
  });
  const content = {
    da: { kind: 'story', heading: 'Syntetisk kladde', body: 'Teksten på dansk' },
    en: { kind: 'story', heading: 'Synthetic draft', body: 'This is draft copy' },
  };
  const args = { document: story, expectedVersion: null, idempotencyKey: 'formatted-example-1', content };
  assert.equal((await post('draft', { ...args, formatting: { en: { heading: [[0, 4, 'strong']] } } })).status, 400);
  assert.equal((await post('draft', { ...args, formatting: { en: { body: [[0, 4, 'a']] } } })).status, 400);
  assert.equal((await post('draft', { ...args, formatting: { en: { body: [[0, 400, 'strong']] } } })).status, 400);
  const formatting = { en: { body: [[0, 4, 'strong']] }, da: { body: [[0, 7, 'em']] } };
  const first = await post('draft', { ...args, formatting });
  assert.equal(first.status, 200);
  const initial = await first.json();
  const retry = await post('draft', { ...args, formatting: { da: formatting.da, en: formatting.en } });
  assert.equal(retry.status, 200);
  assert.deepEqual(await retry.json(), initial);
  assert.equal((await post('draft', { ...args, formatting: { en: { body: [[0, 4, 'em']] } } })).status, 409);
  assert.deepEqual((await (await post('read', { document: story })).json()).draft.formatting, formatting);

  const plainEdit = { ...content, da: { ...content.da, heading: 'Ny titel' } };
  const edit = await post('draft', { ...args, expectedVersion: initial.version, idempotencyKey: 'formatted-example-2', content: plainEdit });
  assert.equal(edit.status, 200);
  assert.deepEqual((await (await post('read', { document: story })).json()).draft.formatting, formatting);
  const edited = await edit.json();
  const changedBody = { ...plainEdit, en: { ...plainEdit.en, body: 'Unformatted replacement' } };
  const replace = await post('draft', { ...args, expectedVersion: edited.version, idempotencyKey: 'formatted-example-3', content: changedBody });
  assert.equal(replace.status, 200);
  const storyBeforeBrief = await (await post('read', { document: story })).json();
  assert.deepEqual(storyBeforeBrief.draft.formatting, { da: formatting.da });

  const brief = { id: '00000000-0000-4000-8000-000000000012', page: 'home', section: 'results', description: 'Private synthetic feature proposal.' };
  assert.equal((await post('change-brief', brief, null)).status, 401);
  assert.equal((await post('change-briefs', { page: 'home' }, await issueJwt('sales-only'))).status, 403);
  assert.equal((await post('change-brief', brief, publisher)).status, 403);
  assert.equal((await post('change-brief', brief, editor, { 'X-Fixture-Mode': 'draft-off' })).status, 403);
  assert.equal((await post('change-brief', brief, editor, { 'X-Fixture-Origin': company })).status, 403);
  assert.equal((await post('change-brief', { ...brief, section: 'no-such-section' })).status, 400);
  assert.equal((await post('change-brief', { ...brief, organization: 'another-org' })).status, 400);
  const saved = await post('change-brief', brief);
  assert.equal(saved.status, 200);
  assert.equal(saved.headers.get('Cache-Control'), 'private, no-store');
  const savedBrief = await saved.json();
  assert.deepEqual(await (await post('change-brief', brief)).json(), savedBrief);
  assert.equal((await post('change-brief', { ...brief, description: 'Changed' })).status, 409);
  assert.equal((await post('change-brief', { ...brief, section: null })).status, 409);
  // The retired Workslip product page is no longer a CMS page.
  assert.equal((await post('change-briefs', { page: 'workslip' })).status, 404);
  assert.deepEqual(await (await post('change-briefs', { page: 'home' }, publisher)).json(), { briefs: [savedBrief.brief] });
  assert.equal((await post('read', { document: { scope: { ...document.scope, site: 'private-change-briefs' }, entry: 'change-briefs' } })).status, 403);
  assert.deepEqual(await (await post('read', { document: story })).json(), storyBeforeBrief);
  assert.doesNotMatch(await (await website.fetch(company + '/')).text(), /draft copy|Unformatted replacement|Private synthetic feature proposal/u);
});

test('the activity overview lists every entry’s audit trail for CMS readers only', { timeout: 30000 }, async t => {
  const { workers, issueJwt, db } = await startWorkers(t);
  const [editor, publisher, salesOnly] = await Promise.all([issueJwt('site-editor'), issueJwt('site-publisher'), issueJwt('sales-only')]);
  const post = (action, body, jwt, headers = {}) => workers.get('authoring').fetch(backoffice + '/api/cms/v1/' + action, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'MRSoftware', ...signedIn(jwt), ...headers },
    body: JSON.stringify(body),
  });
  const json = async response => { assert.equal(response.status, 200); return response.json(); };
  assert.deepEqual(await json(await post('activity', {}, editor)), { events: [], truncated: false });
  // A row written past the CMS, with no audit trail or a damaged one, has nothing to list and does not hide the other entries.
  for (const [entry, state] of [['pricing-page', { version: 'no-audit' }], ['contact-page', { version: 'damaged-audit', audit: 'lost' }]]) {
    await db.prepare('INSERT INTO editorial_documents_v1 (product, tenant, site, entry, version, state) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(...Object.values(document.scope), entry, state.version, JSON.stringify(state)).run();
  }

  const story = { ...document, entry: 'workslip-case' };
  const hero = await json(await post('draft', { document, expectedVersion: null, idempotencyKey: 'activity-hero-1', content: withHeading('Aktivitet') }, editor));
  const saved = await json(await post('draft', { document: story, expectedVersion: null, idempotencyKey: 'activity-story-1', content: {
    da: { kind: 'story', heading: 'Syntetisk kladde', body: 'Teksten på dansk' }, en: { kind: 'story', heading: 'Synthetic draft', body: 'This is draft copy' },
  } }, editor));
  // The publisher confirms the approval the server describes.
  const approval = { document, revision: hero.revision, expectedVersion: hero.version, idempotencyKey: 'activity-hero-2' };
  const { confirmationToken } = await json(await post('approve', approval, publisher));
  await json(await post('approve', { ...approval, confirmationToken }, publisher));
  await json(await post('change-brief', { id: '00000000-0000-4000-8000-000000000013', page: 'home', section: null, description: 'Private synthetic proposal.' }, editor));

  const response = await post('activity', {}, publisher);
  assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
  const { events, truncated } = await json(response);
  assert.equal(truncated, false);
  // Neither account is on BACKOFFICE_PEOPLE, so each shows only the end of its subject.
  assert.deepEqual(events.map(({ at, ...event }) => event), [
    { entry: 'home-hero', action: 'approve', revision: hero.revision, reason: null, email: null, account: subjects['site-publisher'].slice(-4) },
    { entry: 'workslip-case', action: 'draft', revision: saved.revision, reason: null, email: null, account: subjects['site-editor'].slice(-4) },
    { entry: 'home-hero', action: 'draft', revision: hero.revision, reason: null, email: null, account: subjects['site-editor'].slice(-4) },
  ]);
  assert.deepEqual(events.map(event => event.at), events.map(event => event.at).sort().reverse());
  assert.doesNotMatch(JSON.stringify(events), /Private synthetic proposal|0000-4000-8000/u);

  assert.equal((await post('activity', {}, null)).status, 401);
  assert.equal((await post('activity', {}, salesOnly)).status, 403);
  assert.equal((await post('activity', { document }, editor)).status, 400);
  assert.equal((await post('activity', {}, editor, { 'X-Fixture-Origin': company })).status, 403);
  assert.equal((await post('activity', {}, editor, { 'X-Fixture-Mode': 'offline' })).status, 503);
  // It is a Backoffice view, not an MCP tool.
  const tool = await workers.get('authoring').fetch(backoffice + '/mcp/cms', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', 'MCP-Protocol-Version': '2025-11-25', ...signedIn(editor, 'bearer') },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
  });
  assert.doesNotMatch(await tool.text(), /activity/u);
});

test('MCP OAuth discovers and admits only the dedicated CMS resource and registered client', { timeout: 30000 }, async t => {
  const { workers, issueJwt, authy } = await startWorkers(t);
  const worker = workers.get('authoring');
  const resource = backoffice + '/mcp/cms';
  const metadataPath = '/.well-known/oauth-protected-resource/mcp/cms';
  const oauthMode = { 'X-Fixture-Mode': 'mcp-oauth' };
  const rpc = (token, { mode = oauthMode, transport = 'bearer' } = {}) => worker.fetch(resource, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...mode, ...signedIn(token, transport) },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'cms_v1_read', arguments: { document } } }),
  });

  const anonymous = await rpc(null);
  assert.equal(anonymous.status, 401);
  assert.equal(anonymous.headers.get('WWW-Authenticate'), `Bearer resource_metadata="${backoffice}${metadataPath}"`);
  const metadata = await worker.fetch(backoffice + metadataPath, { headers: oauthMode });
  assert.equal(metadata.status, 200);
  assert.deepEqual(await metadata.json(), {
    resource, authorization_servers: ['https://authy.mrsoftware.dk'], bearer_methods_supported: ['header'],
  });
  assert.equal((await worker.fetch(backoffice + metadataPath)).status, 404);
  assert.equal((await worker.fetch(company + metadataPath, { headers: oauthMode })).status, 404);

  const legacy = await issueJwt('site-editor');
  const cms = await issueJwt('site-editor', { audience: resource, client_id: editorialMcpClientId });
  const foreign = await issueJwt('site-editor', { audience: 'https://other.example/mcp', client_id: editorialMcpClientId });
  const wrongClient = await issueJwt('site-editor', { audience: resource, client_id: '22222222-3333-4444-5555-666666666666' });
  const machine = await issueJwt('site-editor', { audience: resource, client_id: editorialMcpClientId, authy_kind: 'machine' });
  for (const token of [legacy, foreign, wrongClient, machine]) assert.equal((await rpc(token)).status, 401);
  assert.equal((await rpc(cms, { transport: 'cookie' })).status, 401);
  assert.equal((await rpc(legacy, { mode: { 'X-Fixture-Mode': 'mcp-oauth-invalid' } })).status, 503);
  assert.deepEqual(authy.introspections, []);

  const allowed = await rpc(cms);
  assert.equal(allowed.status, 200);
  assert.equal(JSON.parse((await allowed.json()).result.content[0].text).version, null);
  assert.deepEqual(authy.introspections, [cms]);
  authy.revoked.add(cms);
  assert.equal((await rpc(cms)).status, 401);
  assert.equal((await rpc(legacy, { mode: {} })).status, 200);
  const browserApi = token => worker.fetch(backoffice + '/api/cms/v1/read', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'MRSoftware', ...oauthMode, ...signedIn(token) },
    body: JSON.stringify({ document }),
  });
  assert.equal((await browserApi(cms)).status, 401);
  assert.equal((await browserApi(legacy)).status, 200);
});

test('a visual draft saves its media with the text and only the published revision serves the files', { timeout: 30000 }, async t => {
  const { workers, issueJwt } = await startWorkers(t);
  const [editor, publisher] = await Promise.all([issueJwt('site-editor'), issueJwt('site-publisher')]);
  const authoring = workers.get('authoring');
  const website = workers.get('reader-a');
  const privatePath = '/api/cms/v1/media/';
  const upload = (kind, body, type, jwt) => authoring.fetch(backoffice + privatePath + 'home-hero/' + kind, {
    method: 'POST', body, headers: { 'Content-Type': type, 'X-Requested-With': 'MRSoftware', 'X-Upload-Length': String(body.length),
      ...signedIn(jwt) },
  });
  const request = (action, args, jwt = editor) => authoring.fetch(backoffice + '/api/cms/v1/' + action, {
    method: 'POST', body: JSON.stringify({ document, ...args }), headers: {
      'Content-Type': 'application/json', 'X-Requested-With': 'MRSoftware', ...signedIn(jwt),
    },
  });
  const editThroughMcp = async args => {
    const send = async input => {
      const response = await authoring.fetch(backoffice + '/mcp/cms', {
        method: 'POST', headers: { 'Content-Type': 'application/json', ...signedIn(editor, 'bearer') },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'cms_v1_draft', arguments: { document, ...input } } }),
      });
      assert.equal(response.status, 200);
      return JSON.parse((await response.json()).result.content[0].text);
    };
    const review = await send(args);
    assert.equal(review.status, 'confirmation_required');
    return send({ ...args, confirmationToken: review.confirmationToken });
  };
  const commit = async (action, args) => {
    const preview = await request(action, args, publisher);
    assert.equal(preview.status, 200);
    const { confirmationToken } = await preview.json();
    const result = await request(action, { ...args, confirmationToken }, publisher);
    assert.equal(result.status, 200);
    return result.json();
  };

  const image = await readFile(new URL('../assets/hero/editorial/home-wide.f1c7605de7cc.webp', import.meta.url));
  const video = await readFile(new URL('../assets/hero/editorial/home.dd5793f1f454.mp4', import.meta.url));
  // Sign-in and role checks can respond before the client finishes sending a
  // file. Keep those requests bodyless and exercise actual transfer below.
  const noMedia = new Uint8Array();
  assert.equal((await upload('image', noMedia, 'image/webp')).status, 401);
  assert.equal((await upload('image', noMedia, 'image/webp', publisher)).status, 403);
  assert.equal((await upload('image', image.subarray(0, 12), 'image/jpeg', editor)).status, 415);
  const uploaded = await Promise.all([upload('image', image, 'image/webp', editor), upload('video', video, 'video/mp4', editor)]);
  for (const response of uploaded) assert.equal(response.status, 201);
  const [{ key: imageKey }, { key: videoKey }] = await Promise.all(uploaded.map(response => response.json()));
  const publicPath = '/cms-media/';
  assert.equal((await website.fetch(company + publicPath + imageKey)).status, 404);
  assert.equal((await authoring.fetch(backoffice + privatePath + imageKey)).status, 401);
  const preview = await authoring.fetch(backoffice + privatePath + imageKey, { headers: signedIn(editor) });
  assert.equal(preview.status, 200);
  assert.equal(preview.headers.get('Cache-Control'), 'private, no-store');
  assert.deepEqual(Buffer.from(await preview.arrayBuffer()), image);

  const media = { image: { key: imageKey, alt: { da: 'En trailer på rampen', en: 'A trailer at the dock' } }, video: { key: videoKey } };
  const args = { expectedVersion: null, idempotencyKey: 'visual-draft', content: baseline, media };
  const prepared = await request('draft', args);
  assert.equal(prepared.status, 200);
  const first = await prepared.json();
  assert.deepEqual(await (await request('draft', args)).json(), first);
  const conflicting = { ...args, media: { ...media, image: { ...media.image, alt: { da: 'En anden tekst', en: 'Different text' } } } };
  assert.equal((await request('draft', conflicting)).status, 409);
  const latest = await editThroughMcp({ expectedVersion: first.version, content: withHeading('Forsidens nye kladde'), idempotencyKey: 'visual-mcp-copy' });
  const read = await (await request('read', {})).json();
  assert.deepEqual(read.draft.media, media);
  assert.equal(read.draft.info.id, latest.revision);
  assert.equal((await website.fetch(company + publicPath + videoKey)).status, 404);

  const revision = latest.revision;
  const approved = await commit('approve', { expectedVersion: latest.version, revision, idempotencyKey: 'visual-approve' });
  const published = await commit('publish', { expectedVersion: approved.version, revision, idempotencyKey: 'visual-publish' });
  const live = await (await website.fetch(company + '/da/')).text();
  assert.ok(live.includes('Forsidens nye kladde'));
  assert.ok(live.includes(`src="${publicPath}${imageKey}"`));
  assert.ok(live.includes(`data-hero-loop="${publicPath}${videoKey}"`));
  assert.match(live, /alt="En trailer på rampen"/);
  const range = await website.fetch(company + publicPath + videoKey, { headers: { Range: 'bytes=0-31' } });
  assert.equal(range.status, 206);
  assert.equal(range.headers.get('Content-Range'), `bytes 0-31/${video.length}`);
  assert.deepEqual(Buffer.from(await range.arrayBuffer()), video.subarray(0, 32));
  const head = await website.fetch(company + publicPath + imageKey, { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(head.headers.get('Content-Length'), String(image.length));
  await commit('withdraw', { expectedVersion: published.version, expectedPublishedRevision: published.publishedRevision,
    idempotencyKey: 'visual-withdraw', reason: 'Finish the synthetic release check' });
  assert.equal((await website.fetch(company + publicPath + imageKey)).status, 404);
});

test('Authy reads only the published parts of its guide, with their pictures', { timeout: 30000 }, async t => {
  const { workers, issueJwt } = await startWorkers(t);
  const [editor, publisher] = await Promise.all([issueJwt('site-editor'), issueJwt('site-publisher')]);
  const website = workers.get('reader-a');
  const guide = async (locale = 'da', init) => website.fetch(company + '/cms-content/authy-guide/' + locale + '.json', init);
  const headers = jwt => ({ 'Content-Type': 'application/json', 'X-Requested-With': 'MRSoftware', ...signedIn(jwt) });
  const api = async (action, entry, args, jwt) => {
    const response = await workers.get('authoring').fetch(backoffice + '/api/cms/v1/' + action, {
      method: 'POST', headers: headers(jwt), body: JSON.stringify({ document: { ...document, entry }, ...args }),
    });
    assert.equal(response.status, 200, action + ' ' + await response.clone().text());
    return response.json();
  };
  const publish = async (entry, { version, revision }) => {
    for (const action of ['approve', 'publish']) {
      const args = { expectedVersion: version, revision };
      const { confirmationToken } = await api(action, entry, args, publisher);
      ({ version } = await api(action, entry, { ...args, confirmationToken, idempotencyKey: `${entry}-${action}` }, publisher));
    }
    return version;
  };
  const image = await readFile(new URL('../assets/hero/editorial/home-compact.cc7ae4466ecd.webp', import.meta.url));
  const upload = entry => workers.get('authoring').fetch(backoffice + `/api/cms/v1/media/${entry}/image`, {
    method: 'POST', body: image, headers: { ...headers(editor), 'Content-Type': 'image/webp', 'Content-Length': String(image.length) },
  });
  const content = heading => ({
    da: { kind: 'story', heading, body: 'En rolle følger med.' }, en: { kind: 'story', heading: 'Roles', body: 'A role goes with you.' },
  });

  const empty = await guide();
  assert.equal(empty.status, 200);
  assert.equal(empty.headers.get('Cache-Control'), 'no-store');
  assert.equal(empty.headers.get('X-Robots-Tag'), 'noindex');
  assert.deepEqual(await empty.json(), { version: 1, locale: 'da', parts: [] });

  assert.equal((await upload('constructor')).status, 404);
  const uploaded = await upload('authy-roles');
  assert.equal(uploaded.status, 201);
  const { key } = await uploaded.json();
  const media = { image: { key, alt: { da: 'Sara er medarbejder', en: 'Sara is an employee' } } };
  const draft = await api('draft', 'authy-roles', { expectedVersion: null, idempotencyKey: 'roles-draft', content: content('Roller'), media }, editor);
  assert.deepEqual((await (await guide()).json()).parts, [], 'a draft stays private');
  assert.equal((await website.fetch(company + '/cms-media/' + key)).status, 404);

  // A part that is published without a picture is left out.
  const bare = await api('draft', 'authy-hierarchy', { expectedVersion: null, idempotencyKey: 'bare-draft', content: content('Hierarki') }, editor);
  await publish('authy-hierarchy', bare);
  const version = await publish('authy-roles', draft);
  const part = { id: 'roles', revision: draft.revision, heading: 'Roller', body: 'En rolle følger med.', image: { path: '/cms-media/' + key, alt: 'Sara er medarbejder' } };
  assert.deepEqual((await (await guide()).json()).parts, [part]);
  const [english] = (await (await guide('en')).json()).parts;
  assert.deepEqual([english.heading, english.image.alt], ['Roles', 'Sara is an employee']);
  assert.deepEqual(Buffer.from(await (await website.fetch(company + '/cms-media/' + key)).arrayBuffer()), image);

  // A newer draft does not change what people see.
  await api('draft', 'authy-roles', { expectedVersion: version, idempotencyKey: 'roles-newer', content: content('Nye roller') }, editor);
  assert.deepEqual((await (await guide()).json()).parts, [part]);

  assert.equal((await guide('da', { method: 'HEAD' })).status, 200);
  assert.equal((await guide('da', { method: 'POST' })).status, 405);
  assert.equal((await guide('de')).status, 404);
  assert.equal((await guide('da', { headers: { 'X-Fixture-Mode': 'disabled' } })).status, 404);
  const offline = await guide('da', { headers: { 'X-Fixture-Mode': 'offline' } });
  assert.equal(offline.status, 503);
  assert.deepEqual(await offline.json(), { error: { code: 'store_unavailable' } });
});

test('signed website CMS roles confirm exact revisions across the Worker API, MCP and public D1 readers', { timeout: 30000 }, async t => {
  const { workers, issueJwt, authy } = await startWorkers(t);
  const [editor, publisher, otherPublisher, salesOnly, otherClient, revokedEditor] = await Promise.all([
    issueJwt('site-editor'), issueJwt('site-publisher'), issueJwt('other-publisher'), issueJwt('sales-only'),
    // A valid Authy token for another relying party.
    issueJwt('site-editor', { audience: '99999999-2222-4333-8444-555555555555' }),
    // A second sign-in by the editor; RS256 is deterministic, so it needs its own claim.
    issueJwt('site-editor', { sid: 'second-session' }),
  ]);
  const post = (path, body, jwt, { host = backoffice, worker = 'authoring', mode, headers = {} } = {}) => workers.get(worker).fetch(host + path, {
    method: 'POST', redirect: 'manual', body: typeof body === 'string' ? body : JSON.stringify(body),
    headers: {
      'Content-Type': 'application/json', 'X-Requested-With': 'MRSoftware',
      ...signedIn(jwt, path === '/mcp/cms' ? 'bearer' : 'cookie'), ...(mode && { 'X-Fixture-Mode': mode }), ...headers,
    },
  });
  const rawApi = (action, args, actor, options) => post('/api/cms/v1/' + action, { document, ...args }, actor, options);
  const api = async (action, args, actor, options, status = 200) => {
    const response = await rawApi(action, args, actor, options);
    const body = await response.text();
    assert.equal(response.status, status, body);
    assert.equal(response.headers.get('Cache-Control'), 'private, no-store', body);
    return JSON.parse(body);
  };
  const rpc = (method, params, actor, options) => post('/mcp/cms', { jsonrpc: '2.0', id: 1, method, params }, actor, {
    ...options, headers: { Accept: 'application/json, text/event-stream', 'MCP-Protocol-Version': '2025-11-25', ...options?.headers },
  });
  const mcp = async (action, args, actor, options) => {
    const response = await rpc('tools/call', { name: `cms_v1_${action}`, arguments: { document, ...args } }, actor, options);
    assert.equal(response.status, 200);
    const { result } = await response.json();
    const value = JSON.parse(result.content[0].text);
    assert.equal(result.isError === true, Boolean(value.error));
    return value;
  };
  const page = (reader, path, { mode, method = 'GET', conditional = false } = {}) => workers.get(reader).fetch(company + path, {
    method, headers: { ...(mode && { 'X-Fixture-Mode': mode }), ...(conditional && { 'If-None-Match': '"bundled"' }) },
  });
  const expectCode = async (response, code) => assert.deepEqual(await response, { error: { code } });
  const expectPage = async (reader, revision, heading, options = {}) => {
    for (const [locale, path] of [['da', '/da/'], ['en', '/']]) {
      const result = await page(reader, path, options);
      assert.equal(result.status, 200);
      assert.equal(result.headers.get('Cache-Control'), 'no-store');
      assert.equal(result.headers.get('X-Cms-Home-Revision'), revision);
      const expected = locale === 'da' ? heading : baseline.en.heading;
      const { emphasis, cta } = baseline[locale];
      assert.deepEqual(readHeroDom(await result.text()), { heading: expected, emphasis, cta });
    }
  };
  const draftArgs = (version, key, content) => ({ expectedVersion: version, idempotencyKey: key, content });
  const changeArgs = (version, revision, key) => ({ expectedVersion: version, revision, idempotencyKey: key });
  const confirm = (args, { confirmationToken }) => ({ ...args, idempotencyKey: args.idempotencyKey ?? crypto.randomUUID(), confirmationToken });
  const commit = async (call, action, args, actor = publisher) => {
    const preview = await call(action, args, actor);
    assert.equal(preview.status, 'confirmation_required', JSON.stringify(preview));
    return call(action, confirm(args, preview), actor);
  };

  await expectCode(api('read', {}, null, {}, 401), 'sign_in_required');
  await expectCode(api('read', {}, otherClient, {}, 401), 'sign_in_required');
  await expectCode(api('read', {}, salesOnly, {}, 403), 'forbidden');
  // Editors are not on the sales list: the CMS admits them by subject, and only the
  // API and MCP clients it admits are introspected at Authy on every request.
  assert.equal((await api('read', {}, editor)).version, null);
  assert.equal((await rpc('tools/list', {}, editor)).status, 200);
  assert.deepEqual(authy.introspections.slice(-2), [editor, editor]);
  await api('read', {}, revokedEditor);
  authy.revoked.add(revokedEditor);
  await expectCode(api('read', {}, revokedEditor, {}, 401), 'sign_in_required');
  assert.equal((await rpc('tools/list', {}, revokedEditor)).status, 401);
  authy.offline = true;
  await expectCode(api('read', {}, editor, {}, 503), 'sign_in_unavailable');
  authy.offline = false;
  // A page load without a session goes to sign-in; a signed-in person without a CMS
  // role sees the no-access page instead of the editor.
  const cmsPage = (jwt, headers = { Accept: 'text/html', 'Sec-Fetch-Dest': 'document' }) => workers.get('authoring').fetch(backoffice + '/backoffice/cms/', {
    redirect: 'manual', headers: { ...headers, ...signedIn(jwt) },
  });
  const signIn = await cmsPage(null);
  assert.equal(signIn.status, 303);
  assert.equal(signIn.headers.get('Location'), '/auth/sign-in?return=%2Fbackoffice%2Fcms%2F');
  assert.equal((await cmsPage(null, { 'Sec-Fetch-Dest': 'iframe' })).status, 401);
  const noAccess = await cmsPage(salesOnly);
  assert.equal(noAccess.status, 403);
  assert.match(await noAccess.text(), /No access to backoffice/);
  await expectCode(api('read', {}, editor, { host: 'https://demos.mrsoftware.dk' }, 404), 'unknown_operation');
  await expectCode(api('read', {}, editor, { mode: 'disabled' }, 404), 'unknown_operation');
  await expectCode(api('read', {}, editor, { mode: 'offline' }, 503), 'store_unavailable');
  await expectCode(api('read', {}, editor, { headers: { 'X-Fixture-Origin': 'https://dashboard.mrsoftware.dk' } }, 403), 'forbidden');
  await expectCode(api('read', {}, editor, { headers: { 'X-Requested-With': '' } }, 403), 'forbidden');
  await expectCode(api('read', { document: { ...document, scope: { ...document.scope, site: 'another-site' } } }, editor, {}, 403), 'forbidden');
  const duplicate = await post('/api/cms/v1/read', '{"document":null,"\\u0064ocument":' + JSON.stringify(document) + '}', editor);
  assert.equal(duplicate.status, 400);
  await expectCode(duplicate.json(), 'invalid_request');
  const tooLarge = await post('/api/cms/v1/read', JSON.stringify({ document }) + ' '.repeat(16_384), editor);
  assert.equal(tooLarge.status, 413);
  const initialization = await rpc('initialize', { protocolVersion: '2025-11-25' }, editor);
  assert.equal((await initialization.json()).result.protocolVersion, '2025-11-25');
  const initialized = await post('/mcp/cms', { jsonrpc: '2.0', method: 'notifications/initialized' }, editor);
  assert.equal(initialized.status, 202);
  const tools = (await (await rpc('tools/list', {}, editor)).json()).result.tools;
  assert.ok(tools.find(tool => tool.name === 'cms_v1_publish').inputSchema.properties.confirmationToken);
  const draftContent = tools.find(tool => tool.name === 'cms_v1_draft').inputSchema.properties.content;
  assert.equal(draftContent.type, 'object');
  assert.equal(draftContent.additionalProperties, false);
  assert.deepEqual(Object.keys(draftContent.properties), ['da', 'en']);
  assert.equal(draftContent.anyOf, undefined);
  assert.equal((await rpc('tools/list', {}, editor, { headers: { 'X-Fixture-Origin': 'https://example.test' } })).status, 403);
  assert.equal((await rpc('tools/list', {}, editor, { headers: { 'MCP-Protocol-Version': 'invalid' } })).status, 400);
  assert.equal((await workers.get('reader-a').fetch(company + '/api/cms/v1/read', { method: 'POST' })).status, 404);

  const firstCopy = withHeading('Syntetisk VVS-overskrift ét');
  const firstArgs = draftArgs(null, 'first-draft', firstCopy);
  await expectCode(api('draft', firstArgs, publisher, {}, 403), 'forbidden');
  await expectCode(api('draft', firstArgs, editor, { mode: 'draft-off' }, 403), 'feature_disabled');
  const first = await api('draft', firstArgs, editor, { headers: { 'X-Fixture-Origin': backoffice } });
  assert.deepEqual(await api('draft', firstArgs, editor, { worker: 'second-authoring' }), first);
  const firstPreview = await mcp('preview', { revision: first.revision }, editor);
  assert.deepEqual(firstPreview.locales.map(({ proposed }) => proposed), [firstCopy.da, firstCopy.en]);
  await expectPage('reader-a', null, baseline.da.heading);

  const approvalArgs = changeArgs(first.version, first.revision, 'first-approval');
  await expectCode(api('approve', approvalArgs, editor, {}, 403), 'forbidden');
  await expectCode(mcp('approve', approvalArgs, editor), 'forbidden');
  await expectCode(api('approve', approvalArgs, publisher, { mode: 'publish-off' }, 403), 'feature_disabled');
  const approved = await commit(api, 'approve', approvalArgs);
  const firstPublishArgs = changeArgs(approved.version, first.revision);
  const publishPreview = await mcp('publish', firstPublishArgs, publisher);
  assert.equal(publishPreview.preview.revision, first.revision);
  assert.equal(publishPreview.preview.expectedVersion, approved.version);
  assert.equal(publishPreview.preview.locales[0].proposed.heading, firstCopy.da.heading);
  assert.equal((await api('read', {}, editor)).version, approved.version);
  await expectPage('reader-b', null, baseline.da.heading);
  const confirmed = confirm(firstPublishArgs, publishPreview);
  await expectCode(mcp('publish', confirmed, editor), 'forbidden');
  const removedRole = await rpc('tools/call', { name: 'cms_v1_publish', arguments: { document, ...confirmed } }, publisher, { mode: 'role-removed' });
  assert.equal(removedRole.status, 403);
  await expectCode(removedRole.json(), 'forbidden');
  await expectCode(mcp('publish', confirmed, publisher, { mode: 'publish-off' }), 'feature_disabled');
  await expectCode(mcp('publish', confirmed, otherPublisher), 'confirmation_invalid');
  await expectCode(api('publish', confirmed, publisher, {}, 403), 'confirmation_invalid');
  await expectCode(mcp('publish', { ...confirmed, revision: crypto.randomUUID() }, publisher), 'confirmation_invalid');
  const published = await mcp('publish', confirmed, publisher, { worker: 'second-authoring' });
  assert.equal(published.publishedRevision, first.revision);
  assert.deepEqual(await mcp('publish', confirmed, publisher), published);
  await expectCode(mcp('publish', { ...confirmed, idempotencyKey: 'different-key' }, publisher), 'stale_version');
  await expectPage('reader-a', first.revision, firstCopy.da.heading, { conditional: true });
  const disabled = await page('reader-a', '/da/', { mode: 'disabled', conditional: true });
  assert.equal(disabled.status, 304);
  assert.equal(disabled.headers.get('X-Cms-Home-Revision'), null);

  const secondCopy = withHeading('Syntetisk VVS-overskrift to');
  const secondArgs = draftArgs(published.version, 'second-draft', secondCopy);
  const secondPreview = await mcp('draft', secondArgs, editor);
  assert.equal((await api('read', {}, editor)).draft.info.id, first.revision);
  const second = await mcp('draft', confirm(secondArgs, secondPreview), editor);
  const secondApproval = await commit(mcp, 'approve', changeArgs(second.version, second.revision, 'second-approval'));
  const latestCopy = withHeading('Kun kladde');
  const latest = await api('draft', draftArgs(secondApproval.version, 'latest-draft', latestCopy), editor);
  // An older approval must not bypass a newer correction that is still waiting for review.
  await expectCode(api('publish', changeArgs(latest.version, second.revision, 'stale-second-publish'), publisher, {}, 409), 'stale_revision');
  for (const reader of ['reader-a', 'reader-b']) await expectPage(reader, first.revision, firstCopy.da.heading);
  const latestApproval = await commit(api, 'approve', changeArgs(latest.version, latest.revision, 'latest-approval'));
  const latestPublished = await commit(api, 'publish', changeArgs(latestApproval.version, latest.revision, 'latest-publish'));
  for (const reader of ['reader-a', 'reader-b']) await expectPage(reader, latest.revision, latestCopy.da.heading);

  const rollback = await commit(api, 'rollback', {
    ...changeArgs(latestPublished.version, first.revision, 'rollback-1'), expectedPublishedRevision: latest.revision, reason: 'Restore the first heading',
  });
  assert.equal(rollback.publishedRevision, first.revision);
  // Reader B last saw the latest publication, and the cold reader had never looked one up.
  await expectPage('reader-a', first.revision, firstCopy.da.heading);
  for (const reader of ['reader-a', 'reader-b', 'reader-cold']) {
    await expectPage(reader, null, baseline.da.heading, { mode: 'offline' });
    await expectPage(reader, first.revision, firstCopy.da.heading);
    assert.equal((await page(reader, '/da/', { method: 'HEAD' })).headers.get('X-Cms-Home-Revision'), first.revision);
  }

  const withdrawal = await commit(mcp, 'withdraw', {
    expectedVersion: rollback.version, expectedPublishedRevision: first.revision, idempotencyKey: 'withdraw-1', reason: 'Return to bundled copy',
  });
  assert.equal(withdrawal.publishedRevision, null);
  assert.deepEqual(await mcp('publish', confirmed, publisher), published);
  for (const reader of ['reader-a', 'reader-b', 'reader-cold']) {
    await expectPage(reader, null, baseline.da.heading, { mode: 'offline' });
    await expectPage(reader, null, baseline.da.heading);
  }
  await expectCode(mcp('rollback', {
    ...changeArgs(withdrawal.version, first.revision, 'rollback-2'), expectedPublishedRevision: first.revision, reason: 'Stale rollback',
  }, publisher), 'stale_version');
  const state = await api('read', {}, editor, { worker: 'second-authoring' });
  assert.equal(state.draft.info.id, latest.revision);
  assert.equal(state.draft.content.da.heading, 'Kun kladde');
  assert.equal(state.draft.info.parent, second.revision);
  assert.deepEqual(state.audit.slice(-2).map(({ action, actor }) => ({ action, actor })), [
    { action: 'rollback', actor: subjects['site-publisher'] }, { action: 'withdraw', actor: subjects['site-publisher'] },
  ]);

  const concurrent = await Promise.all([
    rawApi('draft', draftArgs(state.version, 'racing-first', firstCopy), editor),
    rawApi('draft', draftArgs(state.version, 'racing-second', secondCopy), editor, { worker: 'second-authoring' }),
  ]);
  assert.deepEqual(concurrent.map(({ status }) => status).sort(), [200, 409]);
  await expectCode(concurrent.find(({ status }) => status === 409).json(), 'stale_version');
  const winner = await concurrent.find(({ status }) => status === 200).json();
  assert.equal((await api('read', {}, editor)).version, winner.version);

  const product = { ...document, entry: 'home-page' };
  const fields = {
    da: { kind: 'fields', fields: [{ id: 'stories-heading', text: 'Tid & opgaver' }] },
    en: { kind: 'fields', fields: [] },
  };
  const catalog = await mcp('read', { document: product }, editor);
  assert.equal(catalog.page.fields.da[0].id, 'stories-heading');
  const unknown = { ...fields, da: { kind: 'fields', fields: [{ id: 'unknown-field', text: 'Other copy' }] } };
  await expectCode(mcp('draft', { document: product, ...draftArgs(null, 'product-invalid', unknown) }, editor), 'invalid_content');
  assert.equal((await api('read', { document: product }, editor)).version, null);
  const productDraft = await commit(mcp, 'draft', { document: product, ...draftArgs(null, 'product-draft', fields) }, editor);
  const productPath = '/da/';
  assert.equal((await page('reader-a', productPath)).headers.get('X-Cms-Page-Revision'), null);
  const productApproval = await commit(api, 'approve', { document: product, ...changeArgs(productDraft.version, productDraft.revision, 'product-approve') });
  const productPublication = await commit(api, 'publish', { document: product, ...changeArgs(productApproval.version, productDraft.revision, 'product-publish') });
  const productHtml = await page('reader-b', productPath, { conditional: true });
  assert.equal(productHtml.headers.get('X-Cms-Page-Revision'), productDraft.revision);
  assert.match(await productHtml.text(), /id="stories-heading"[^>]*>Tid &amp; opgaver<\/h2>/u);
  assert.match(await (await page('reader-a', '/')).text(), /id="stories-heading"[^>]*>[^<]+<\/h2>/u);
  assert.doesNotMatch(await (await page('reader-a', '/')).text(), /Tid &amp; opgaver/);
  assert.equal((await page('reader-a', '/stories/the-choices/')).headers.get('X-Cms-Page-Revision'), null);
  await commit(mcp, 'withdraw', {
    document: product, expectedVersion: productPublication.version, expectedPublishedRevision: productDraft.revision,
    idempotencyKey: 'product-withdraw', reason: 'Restore bundled homepage copy',
  });
  assert.equal((await page('reader-cold', productPath)).headers.get('X-Cms-Page-Revision'), null);
});

test('translation suggestions share API and MCP permissions and rollback reads the saved translation', async t => {
  const requests = [];
  let available = true;
  const { workers, issueJwt } = await startWorkers(t, { translator: async request => {
    // The editor's session never travels to the translation service.
    assert.equal(request.headers.get('Cookie'), null);
    assert.doesNotMatch(request.headers.get('Authorization') ?? '', /\./);
    requests.push(await request.json());
    return available ? Response.json({ translations: ['A saved translation'] }) : new Response(null, { status: 503 });
  } });
  const [editor, publisher] = await Promise.all([issueJwt('site-editor'), issueJwt('site-publisher')]);
  const product = { ...document, entry: 'home-page' };
  const post = (path, body, actor, mode) => workers.get('authoring').fetch(backoffice + path, {
    method: 'POST', body: JSON.stringify(body),
    headers: {
      'Content-Type': 'application/json', 'X-Requested-With': 'MRSoftware',
      ...signedIn(actor, path === '/mcp/cms' ? 'bearer' : 'cookie'), ...(mode && { 'X-Fixture-Mode': mode }),
    },
  });
  const api = async (action, args = {}, actor = editor, { status = 200, mode } = {}) => {
    const response = await post('/api/cms/v1/' + action, { document: product, ...args }, actor, mode);
    const value = await response.json();
    assert.equal(response.status, status, JSON.stringify(value));
    return value;
  };
  const mcp = async (method, params, mode) => {
    const response = await post('/mcp/cms', { jsonrpc: '2.0', id: 1, method, params }, editor, mode);
    assert.equal(response.status, 200);
    return (await response.json()).result;
  };
  const change = async (action, args, actor = publisher) => {
    const prepared = await api(action, args, actor);
    assert.equal(prepared.status, 'confirmation_required');
    return api(action, { ...args, confirmationToken: prepared.confirmationToken, idempotencyKey: crypto.randomUUID() }, actor);
  };
  const translate = { expectedVersion: null, sourceLocale: 'da', fields: [{ id: 'integrations-heading', text: 'En gemt oversættelse' }] };
  const hidden = await mcp('tools/list', {}, 'translation-off');
  assert.ok(!hidden.tools.some(tool => tool.name === 'cms_v1_translate'));
  const advertised = (await mcp('tools/list', {})).tools.find(tool => tool.name === 'cms_v1_translate');
  assert.equal(advertised.annotations.readOnlyHint, true);
  assert.deepEqual(await api('translate', translate, publisher, { status: 403 }), { error: { code: 'forbidden' } });
  assert.deepEqual(await api('translate', translate, editor, { status: 403, mode: 'draft-off' }), { error: { code: 'feature_disabled' } });
  await api('translate', { ...translate, document: { ...product, scope: { ...product.scope, tenant: 'another-tenant' } } }, editor, { status: 403 });
  assert.deepEqual(await api('translate', { ...translate, fields: [{ id: 'unlisted', text: 'Secret' }] }, editor, { status: 400 }),
    { error: { code: 'invalid_request' } });
  assert.equal(requests.length, 0);

  const suggestion = await api('translate', translate);
  assert.deepEqual(suggestion, { version: null, locale: 'en', fields: [{ id: 'integrations-heading', text: 'A saved translation' }] });
  const proposed = await mcp('tools/call', { name: 'cms_v1_translate', arguments: { document: product, ...translate } });
  assert.deepEqual(JSON.parse(proposed.content[0].text), suggestion);
  assert.deepEqual(requests, Array(2).fill({ from: 'da', to: 'en', texts: ['En gemt oversættelse'] }));
  assert.equal((await api('read')).version, null);
  available = false;
  assert.deepEqual(await api('translate', translate, editor, { status: 503 }), { error: { code: 'translation_unavailable' } });
  assert.equal((await api('read')).version, null);

  const block = fields => ({ kind: 'fields', fields });
  const publish = async (expectedVersion, content) => {
    const args = { document: product, expectedVersion, content, idempotencyKey: crypto.randomUUID() };
    const draftCall = async argumentsForTool => {
      const { content, isError } = await mcp('tools/call', { name: 'cms_v1_draft', arguments: argumentsForTool });
      assert.equal(Boolean(isError), false, content[0].text);
      return JSON.parse(content[0].text);
    };
    const prepared = await draftCall(args);
    assert.equal(prepared.status, 'confirmation_required');
    assert.deepEqual(Object.fromEntries(prepared.preview.locales.map(({ locale, proposed }) => [locale, proposed])), content);
    const draft = await draftCall({ ...args, confirmationToken: prepared.confirmationToken });
    const approval = await change('approve', { expectedVersion: draft.version, revision: draft.revision });
    const { version } = await change('publish', { expectedVersion: approval.version, revision: draft.revision });
    return { version, revision: draft.revision };
  };
  const first = await publish(null, { da: block(translate.fields), en: block(suggestion.fields) });
  assert.deepEqual(await api('translate', translate, editor, { status: 409 }), { error: { code: 'stale_version' } });
  const second = await publish(first.version, {
    da: block([{ id: 'integrations-heading', text: 'Nyere dansk tekst' }]),
    en: block([{ id: 'integrations-heading', text: 'Newer English copy' }]),
  });
  await change('rollback', {
    expectedVersion: second.version, expectedPublishedRevision: second.revision, revision: first.revision,
    reason: 'Restore the reviewed translation',
  });
  for (const [path, text] of [
    ['/da/', 'En gemt oversættelse'],
    ['/', 'A saved translation'],
  ]) {
    const response = await workers.get('reader-cold').fetch(company + path);
    assert.equal(response.headers.get('X-Cms-Page-Revision'), first.revision);
    assert.match(await response.text(), new RegExp('id="integrations-heading"[^>]*>' + text + '</h2>', 'u'));
  }
  assert.equal(requests.length, 3);
});

test('Choices uses the Boney template on both existing routes through the same API and MCP', async t => {
  const { workers, issueJwt } = await startWorkers(t);
  const [editor, publisher] = await Promise.all([issueJwt('site-editor'), issueJwt('site-publisher')]);
  const authoring = workers.get('authoring');
  const website = workers.get('reader-a');
  const page = { ...document, entry: 'the-choices' };
  const paths = { da: '/da/stories/the-choices/', en: '/stories/the-choices/' };
  const send = async (operation, args, actor, transport) => {
    const body = { document: page, ...args };
    const isMcp = transport === 'mcp';
    const response = await authoring.fetch(backoffice + (isMcp ? '/mcp/cms' : `/api/cms/v1/${operation}`), {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'MRSoftware', ...signedIn(actor, isMcp ? 'bearer' : 'cookie') },
      body: JSON.stringify(isMcp ? { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: `cms_v1_${operation}`, arguments: body } } : body),
    });
    const result = await response.json();
    return isMcp ? JSON.parse(result.result.content[0].text) : result;
  };
  const confirm = async (operation, args, actor = publisher, transport = 'api') => {
    const preview = await send(operation, args, actor, transport);
    assert.equal(preview.status, 'confirmation_required');
    return send(operation, { ...args, confirmationToken: preview.confirmationToken }, actor, transport);
  };
  const copy = heading => Object.fromEntries(Object.entries(paths).map(([locale, path]) => [locale, {
    kind: 'page', id: page.entry, path, template: { id: 'hero-story', version: 'v1' }, blocks: [
      { id: 'hero', content: { ...baseline[locale], heading } },
      { id: 'story', content: { kind: 'story', heading: 'Editorial story', body: 'Fewer emails & one order',
        link: baseline[locale].cta, media: { variant: 'choices-workflow', alt: 'Warehouse, orders & paperwork' } } },
    ],
  }]));
  const fallback = {};
  for (const [locale, path] of Object.entries(paths)) fallback[locale] = await (await website.fetch(company + path)).text();
  const draft = (content, expectedVersion = null) => ({ content, expectedVersion, idempotencyKey: crypto.randomUUID() });
  const publish = async revision => {
    const args = { expectedVersion: revision.version, revision: revision.revision };
    const approved = await confirm('approve', { ...args, idempotencyKey: crypto.randomUUID() });
    return confirm('publish', { ...args, expectedVersion: approved.version, idempotencyKey: crypto.randomUUID() });
  };

  const firstCopy = copy('Editorial heading');
  const wrongPath = { ...firstCopy, da: { ...firstCopy.da, path: paths.en } };
  assert.deepEqual(await send('draft', draft(wrongPath), editor, 'api'), { error: { code: 'invalid_content' } });
  const first = await confirm('draft', draft(firstCopy), editor, 'mcp');
  assert.equal((await send('preview', { revision: first.revision }, editor, 'api')).locales[0].proposed.path, paths.da);
  assert.equal(await (await website.fetch(company + paths.da)).text(), fallback.da);
  const firstPublication = await publish(first);
  assert.equal(firstPublication.publishedRevision, first.revision);
  for (const [locale, path] of Object.entries(paths)) {
    const response = await website.fetch(company + path, { headers: { 'If-None-Match': '"bundled"' } });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('X-Cms-Page-Revision'), first.revision);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert.equal(response.headers.get('ETag'), null);
    const html = await response.text();
    assert.ok(html.includes('Editorial heading') && html.includes('Fewer emails &amp; one order'));
    assert.ok(html.includes('Warehouse, orders &amp; paperwork'));
    for (const pattern of [/<link rel="canonical"[^>]+>/, /<a class="language-switch"[^>]+>[^<]+<\/a>/, /<footer[\s\S]+?<\/footer>/]) {
      assert.equal(html.match(pattern)?.[0], fallback[locale].match(pattern)?.[0]);
    }
    assert.equal((await website.fetch(company + path, { method: 'HEAD' })).headers.get('X-Cms-Page-Revision'), first.revision);
  }
  const second = await send('draft', draft(copy('Second editorial heading'), firstPublication.version), editor, 'api');
  const secondPublication = await publish(second);
  const rollback = await confirm('rollback', { expectedVersion: secondPublication.version, expectedPublishedRevision: second.revision,
    revision: first.revision, reason: 'Restore the first revision', idempotencyKey: crypto.randomUUID() }, publisher, 'mcp');
  assert.equal(rollback.publishedRevision, first.revision);
  assert.equal((await website.fetch(company + paths.da)).headers.get('X-Cms-Page-Revision'), first.revision);
  const offline = await website.fetch(company + paths.da, { headers: { 'X-Fixture-Mode': 'offline' } });
  assert.equal(offline.headers.get('X-Cms-Page-Revision'), null);
  assert.equal(await offline.text(), fallback.da);
  await confirm('withdraw', { expectedVersion: rollback.version, expectedPublishedRevision: first.revision,
    reason: 'Use bundled copy', idempotencyKey: crypto.randomUUID() });
  assert.equal(await (await website.fetch(company + paths.en)).text(), fallback.en);
});

test('the private queue tool requires confirmation and previews only the originating draft', { timeout: 30000 }, async t => {
  const jobId = '12345678-2222-4333-8444-555555555555';
  let enqueued = 0;
  let acknowledged = 0;
  const { workers, issueJwt } = await startWorkers(t, { queueTransport: async request => {
    const url = new URL(request.url);
    if (url.hostname === 'login.microsoftonline.com') {
      assert.equal(new URLSearchParams(await request.text()).get('client_secret'), 'cms-argos-fixture');
      return Response.json({ access_token: 'fixture-token', token_type: 'Bearer' });
    }
    assert.equal(request.headers.get('Authorization'), 'Bearer fixture-token');
    if (request.method === 'POST') {
      enqueued++;
      const encoded = (await request.text()).match(/<MessageText>([^<]+)<\/MessageText>/)[1];
      assert.deepEqual(JSON.parse(Buffer.from(encoded, 'base64')), {
        version: 1, jobId, request: { from: 'da', to: 'en', texts: ['Sælg æbler'] },
      });
      return new Response(null, { status: 201 });
    }
    if (request.method === 'DELETE') {
      acknowledged++;
      return new Response(null, { status: 204 });
    }
    const encoded = Buffer.from(JSON.stringify({ version: 1, jobId, result: { translations: ['Sell apples'] } })).toString('base64');
    return new Response('<QueueMessagesList><QueueMessage><MessageId>12345678-1111-4333-8444-555555555555</MessageId><PopReceipt>YQ==</PopReceipt><MessageText>' + encoded + '</MessageText></QueueMessage></QueueMessagesList>');
  } });
  const worker = workers.get('authoring');
  const editor = await issueJwt('site-editor');
  const publisher = await issueJwt('site-publisher');
  const headers = (token, transport) => ({ ...signedIn(token, transport), 'Content-Type': 'application/json', 'X-Requested-With': 'MRSoftware' });
  const api = (action, input, actor = editor) => worker.fetch(backoffice + '/api/cms/v1/' + action, {
    method: 'POST', headers: headers(actor), body: JSON.stringify(input),
  });
  const mcp = async (action, args) => {
    const response = await worker.fetch(backoffice + '/mcp/cms', { method: 'POST', headers: headers(editor, 'bearer'), body: JSON.stringify({
      jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'cms_v1_' + action, arguments: args },
    }) });
    return JSON.parse((await response.json()).result.content[0].text);
  };
  const draft = await api('draft', { document, expectedVersion: null, idempotencyKey: '13245678-2222-4333-8444-555555555555', content: baseline });
  assert.equal(draft.status, 200);
  const { version } = await draft.json();
  const args = { jobId, document, expectedVersion: version, sourceLocale: 'da', fields: [{ id: 'heading', text: 'Sælg æbler' }] };
  const review = await mcp('translation-start', args);
  assert.equal(review.status, 'confirmation_required');
  assert.equal(enqueued, 0);
  const submitted = await mcp('translation-start', { ...args, confirmationToken: review.confirmationToken });
  assert.equal(submitted.status, 'queued', JSON.stringify(submitted));
  assert.equal(enqueued, 1);
  assert.equal((await api('translation-status', { jobId }, publisher)).status, 403);
  const result = await api('translation-collect', { jobId });
  assert.equal(result.status, 200);
  assert.deepEqual(await result.json(), { status: 'ready', jobId, version, locale: 'en', fields: [{ id: 'heading', text: 'Sell apples' }] });
  assert.equal(acknowledged, 1);
  const unchanged = await (await api('read', { document })).json();
  assert.equal(unchanged.version, version);
  assert.equal(unchanged.publishedRevision, null);
});

test('the language overview shows every part against its chosen languages and puts a failed one back in line', { timeout: 30000 }, async t => {
  const { acceptLocaleDraftReply, dispatchLocaleDrafts } = await import('../cms/editorial-locale-drafts.mjs');
  const { workers, issueJwt, db } = await startWorkers(t, { queueTransport: () => assert.fail('The overview never reaches the queue') });
  const [editor, publisher, salesOnly] = await Promise.all([issueJwt('site-editor'), issueJwt('site-publisher'), issueJwt('sales-only')]);
  const post = async (action, body, jwt = editor, status = 200) => {
    const response = await workers.get('authoring').fetch(backoffice + '/api/cms/v1/' + action, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'MRSoftware', ...signedIn(jwt) }, body: JSON.stringify(body),
    });
    const result = await response.json();
    assert.equal(response.status, status, JSON.stringify(result));
    assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
    return result;
  };
  const cells = async entry => (await post('languages', {})).entries.find(item => item.entry === entry).drafts;
  const stage = (heading, expectedVersion, extra = {}) => ({ document, content: withHeading(heading), expectedVersion, idempotencyKey: crypto.randomUUID(), ...extra });

  const empty = await post('languages', {});
  assert.equal(empty.targets.length, 49);
  assert.deepEqual(empty.queue, { limit: 6, sending: 0, waiting: 0 });
  assert.equal(empty.attemptsLimit, 3);
  assert.ok(empty.entries.some(item => item.entry === 'pricing-page') && empty.entries.every(item => item.drafts.length === 0));

  // The hero belongs to the homepage, so its languages are also those of the other homepage parts.
  const first = await post('draft', stage('Første danske tekst', null, { translationLocales: ['de', 'pt-BR'] }));
  const waiting = await post('languages', {});
  assert.deepEqual(waiting.queue, { limit: 6, sending: 0, waiting: 2 });
  assert.deepEqual(waiting.entries.filter(item => item.drafts.length).map(item => item.entry).sort(), ['home-hero', 'home-page', 'workslip-case']);
  assert.deepEqual(await cells('home-hero'), [{ locale: 'de', status: 'pending' }, { locale: 'pt-BR', status: 'pending' }]);
  assert.deepEqual(await cells('workslip-case'), [{ locale: 'de', status: 'missing' }, { locale: 'pt-BR', status: 'missing' }]);

  const env = { EDITORIAL_CMS: db };
  const sent = [];
  const queue = { async submit(encoded) { sent.push(JSON.parse(Buffer.from(encoded, 'base64'))); } };
  const reply = (job, text) => ({ jobId: job.jobId, translations: job.request.texts.map(() => text) });
  await dispatchLocaleDrafts(env, queue);
  assert.deepEqual((await post('languages', {})).queue, { limit: 6, sending: 2, waiting: 0 });
  assert.deepEqual((await cells('home-hero')).map(cell => cell.status), ['queued', 'queued']);
  await acceptLocaleDraftReply(env, reply(sent[0], 'Deutscher Text'));
  await acceptLocaleDraftReply(env, reply(sent[1], 'x'.repeat(121)));
  assert.deepEqual(await cells('home-hero'), [{ locale: 'de', status: 'ready' }, { locale: 'pt-BR', status: 'failed', attempts: 1 }]);

  // A failed part is never sent again by itself.
  await dispatchLocaleDrafts(env, queue);
  assert.equal(sent.length, 2);
  await post('languages-retry', { entry: 'home-hero', locale: 'pt-BR' }, publisher, 403);
  await post('languages-retry', { entry: 'home-hero', locale: 'pt-BR' }, salesOnly, 403);
  await post('languages-retry', { entry: 'home-hero', locale: 'de' }, editor, 404);
  await post('languages-retry', { entry: 'home-hero', locale: 'kl' }, editor, 400);
  await post('languages-retry', { entry: 'not-an-entry', locale: 'de' }, editor, 404);
  await post('languages-retry', { entry: 'home-hero' }, editor, 400);
  await post('languages-retry', { entry: 'home-hero', locale: 'pt-BR', force: 'yes' }, editor, 400);
  assert.deepEqual(await post('languages-retry', { entry: 'home-hero', locale: 'pt-BR' }), { retried: 1 });
  assert.deepEqual((await cells('home-hero'))[1], { locale: 'pt-BR', status: 'pending' });
  await post('languages-retry', { entry: 'home-hero', locale: 'pt-BR' }, editor, 404);
  await dispatchLocaleDrafts(env, queue);
  assert.equal(sent.length, 3);
  assert.equal(sent[2].request.to, 'pt-BR');
  const { attempts } = await db.prepare(`SELECT attempts FROM editorial_locale_drafts_v1 WHERE job_id=?`).bind(sent[2].jobId).first();
  assert.equal(attempts, 1);
  await acceptLocaleDraftReply(env, reply(sent[2], 'Texto português'));
  assert.deepEqual((await cells('home-hero')).map(cell => cell.status), ['ready', 'ready']);

  // A language that leaves the page has no cell, and its finished translation cannot be retried or shown.
  const second = await post('draft', stage('Ny dansk tekst', first.version, { translationLocales: ['de'] }));
  assert.deepEqual(await cells('home-hero'), [{ locale: 'de', status: 'pending' }]);
  // Chosen again without a new Danish text: only the translation of the earlier text is left.
  await db.prepare(`UPDATE editorial_translation_languages_v1 SET locales='["de","pt-BR"]' WHERE page='home-page'`).run();
  assert.deepEqual(await cells('home-hero'), [{ locale: 'de', status: 'pending' }, { locale: 'pt-BR', status: 'outdated' }]);
  await post('languages-retry', { entry: 'home-hero', locale: 'pt-BR' }, editor, 404);
  assert.equal((await post('read', { document })).version, second.version);

  await post('languages', {}, publisher);
  await post('languages', {}, null, 401);
  await post('languages', {}, salesOnly, 403);
  await post('languages', { document }, editor, 400);
  // It is a Backoffice view, not an MCP tool.
  const tool = await workers.get('authoring').fetch(backoffice + '/mcp/cms', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', 'MCP-Protocol-Version': '2025-11-25', ...signedIn(editor, 'bearer') },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
  });
  assert.doesNotMatch(await tool.text(), /languages/u);
});

test('the language overview says the queue is off instead of reading tables that may not exist', { timeout: 30000 }, async t => {
  const { workers, issueJwt } = await startWorkers(t);
  const editor = await issueJwt('site-editor');
  for (const [action, body] of [['languages', {}], ['languages-retry', { entry: 'home-hero', locale: 'de' }]]) {
    const response = await workers.get('authoring').fetch(backoffice + '/api/cms/v1/' + action, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'MRSoftware', ...signedIn(editor) }, body: JSON.stringify(body),
    });
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), { error: { code: 'feature_disabled' } });
  }
});

test('one Danish draft creates private locale drafts and stale or duplicate replies cannot replace them', { timeout: 30000 }, async t => {
  const { acceptLocaleDraftReply, dispatchLocaleDrafts, readLocaleDraft } = await import('../cms/editorial-locale-drafts.mjs');
  const { workers, issueJwt, db } = await startWorkers(t, { queueTransport: () => assert.fail('Saving a draft persists the outbox') });
  const worker = workers.get('authoring');
  const editor = await issueJwt('site-editor');
  const api = async (action, input = {}, status = 200) => {
    const response = await worker.fetch(backoffice + '/api/cms/v1/' + action, {
      method: 'POST', headers: { ...signedIn(editor), 'Content-Type': 'application/json', 'X-Requested-With': 'MRSoftware' },
      body: JSON.stringify({ document, ...input }),
    });
    const body = await response.json();
    assert.equal(response.status, status, JSON.stringify(body));
    return body;
  };
  const stage = (heading, expectedVersion, extra = {}) => ({
    content: withHeading(heading), expectedVersion, idempotencyKey: crypto.randomUUID(), ...extra,
  });
  const first = await api('draft', stage('Første danske tekst', null, { translationLocales: ['de', 'pt-BR'] }));
  const pending = await api('read');
  assert.equal(pending.translationDrafts.targets.length, 49);
  assert.deepEqual(pending.translationDrafts.selected, ['de', 'pt-BR']);
  assert.equal(pending.translationDrafts.drafts.length, 2);
  assert.ok(pending.translationDrafts.drafts.every(row => row.status === 'pending'));
  const env = { EDITORIAL_CMS: db };
  const sent = [];
  const queue = { async submit(encoded) { sent.push(JSON.parse(Buffer.from(encoded, 'base64'))); } };
  await dispatchLocaleDrafts(env, queue);
  assert.deepEqual(sent.map(job => job.request.to), ['de', 'pt-BR']);
  assert.ok(sent.every(job => job.request.from === 'da' && job.request.texts[0] === 'Første danske tekst'));

  const second = await api('draft', stage('Ny dansk tekst', first.version));
  const reply = (job, text) => ({ jobId: job.jobId, translations: job.request.texts.map(() => text) });
  await acceptLocaleDraftReply(env, reply(sent[0], 'Obsolete result'));
  await acceptLocaleDraftReply(env, reply(sent[1], 'Obsolete result'));
  assert.ok((await api('read')).translationDrafts.drafts.every(row => row.status === 'pending'));
  await dispatchLocaleDrafts(env, queue);
  assert.equal(sent.length, 4);
  assert.ok(sent.slice(2).every(job => job.request.texts[0] === 'Ny dansk tekst'));
  await acceptLocaleDraftReply(env, reply(sent[2], 'Neuer dänischer Text'));
  await acceptLocaleDraftReply(env, reply(sent[3], 'Novo texto dinamarquês'));
  await acceptLocaleDraftReply(env, reply(sent[2], 'Duplicate result'));
  const ready = await api('read');
  assert.equal(ready.version, second.version);
  assert.equal(ready.draft.content.da.heading, 'Ny dansk tekst');
  assert.equal(ready.publishedRevision, null);
  assert.ok(ready.translationDrafts.drafts.every(row => row.status === 'ready'));
  assert.equal((await readLocaleDraft(env, document.entry, ready.draft, 'de')).heading, 'Neuer dänischer Text');
  assert.equal((await readLocaleDraft(env, document.entry, ready.draft, 'pt-BR')).heading, 'Novo texto dinamarquês');
  await assert.rejects(readLocaleDraft(env, document.entry, pending.draft, 'de'), { code: 'translation_job_not_found' });
  await api('draft', stage('Ugyldigt målsprog', second.version, { translationLocales: ['kl'] }), 400);

  await api('draft', stage('Kontrollér felternes grænser', second.version));
  await dispatchLocaleDrafts(env, queue);
  assert.equal(sent.length, 6);
  await acceptLocaleDraftReply(env, reply(sent[4], 'x'.repeat(121)));
  await acceptLocaleDraftReply(env, reply(sent[5], null));
  const failed = await api('read');
  assert.ok(failed.translationDrafts.drafts.every(row => row.status === 'failed'));
  await assert.rejects(readLocaleDraft(env, document.entry, failed.draft, 'de'), { code: 'translation_job_not_found' });
});
