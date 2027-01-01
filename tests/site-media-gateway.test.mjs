import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { siteMediaView } from '../cms/site-media-gateway.mjs';
import { createAzurePlatformCmsOrigin } from '../tools/azure-platform-cms-origin.mjs';
import { fakeAuthy, fixtureOwner, platformFixture, settings, target } from './helpers/platform-cms-fixture.mjs';
import { picture, siteMediaBackend } from './helpers/site-media-fixture.mjs';

const origin = 'https://cms.mrsoftware.dk';
const backend = 'https://ca-platform-cms-prod.fixture1.swedencentral.azurecontainerapps.io';
const film = await readFile(new URL('fixtures/room-clip.mp4', import.meta.url));
const image = await readFile(new URL('../assets/images/stories/shipment/ready-mobile.webp', import.meta.url));
const version = 'b'.repeat(64);

async function editor(t, media, { fetcher, authy = fakeAuthy } = {}) {
  const bundle = await mkdtemp(join(tmpdir(), 'media-gateway-'));
  t.after(() => rm(bundle, { recursive: true, force: true }));
  await mkdir(bundle, { recursive: true });
  await writeFile(join(bundle, 'index.html'), '<h1>CMS</h1>');
  await writeFile(join(bundle, 'assets.json'), '[]');
  const server = await createAzurePlatformCmsOrigin(bundle, { ...settings, PLATFORM_CMS_PRIVATE_BACKEND: backend }, { authy, ownerSubject: fixtureOwner,
    fetcher: fetcher ?? platformFixture(undefined, { media }).fetcher, backendFingerprint: createHash('sha256').update(backend).digest('hex') });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
  const send = (path, body, headers = {}, method = 'POST') => new Promise((resolve, reject) => {
    const call = request({ host: '127.0.0.1', port: server.address().port, path, method, agent: false, headers: { Host: 'cms.mrsoftware.dk', Origin: origin,
      Cookie: '__Host-mr-platform-cms=cms-fixture-token', 'X-Requested-With': 'MRSoftware', 'Content-Type': 'application/json', ...headers } }, async answer => {
      const parts = [];
      for await (const part of answer) parts.push(part);
      const bytes = Buffer.concat(parts);
      resolve({ status: answer.statusCode, headers: answer.headers, bytes, get json() { return JSON.parse(bytes); } });
    });
    call.on('error', reject);
    call.end(body);
  });
  return Object.assign((operation, body = {}, headers) => send('/api/cms/platform/' + operation, Buffer.isBuffer(body) ? body : JSON.stringify(body), headers), { send });
}

test('a picture and a film go up, are saved, published, taken back and removed', async t => {
  const cms = siteMediaBackend(), call = await editor(t, cms);
  const start = (await call('media-read')).json;
  assert.deepEqual(start, { version: start.version, canPublish: true, places: {} });
  const still = (await call('media-upload', image, { 'Content-Type': 'image/webp' })).json.file;
  const clip = (await call('media-upload', film, { 'Content-Type': 'video/mp4' })).json.file;
  assert.equal(clip, createHash('sha256').update(film).digest('hex') + '.mp4');
  assert.ok(cms.files.get(clip).bytes.equals(film));
  const shown = await call('media-file', { file: clip });
  assert.equal(shown.headers['content-type'], 'video/mp4');
  assert.match(shown.headers['cache-control'], /no-store/);
  assert.ok(shown.bytes.equals(film));
  assert.equal((await call('media-file', { file: 'c'.repeat(64) + '.webp' })).status, 404);

  const media = { picture: { file: still, width: 900, height: 1125 }, film: clip, alt: { da: 'Kassen læsses', en: 'The box is loaded' } };
  const saved = (await call('media-save', { version: start.version, place: 'roady-film', media })).json;
  assert.deepEqual(saved.places, { 'roady-film': { draft: media, canUndo: false } });
  assert.deepEqual(cms.published(), {});
  const live = (await call('media-publish', { version: saved.version, place: 'roady-film', confirmed: true })).json;
  assert.deepEqual(live.places['roady-film'], { draft: media, published: media, canUndo: true });
  const back = (await call('media-undo', { version: live.version, place: 'roady-film', confirmed: true })).json;
  assert.deepEqual(back.places['roady-film'], { draft: media, canUndo: false });
  assert.deepEqual((await call('media-save', { version: back.version, place: 'roady-film' })).json.places, {});
});

test('only a complete change to a place on the site reaches the CMS', async t => {
  const cms = siteMediaBackend(), call = await editor(t, cms), good = { version, place: 'home-start', media: picture('start') };
  for (const [operation, body] of [
    ['media-save', { ...good, place: 'home-unknown' }], ['media-save', { ...good, version: 'latest' }], ['media-save', { ...good, media: null }],
    ['media-save', { ...good, media: { ...good.media, alt: { da: 'Kun dansk' } } }], ['media-save', { ...good, media: { ...good.media, link: 'x' } }],
    ['media-save', { ...good, media: picture('start', { film: true }) }], ['media-save', { ...good, place: 'home-demo' }],
    ['media-publish', { version, place: 'home-start' }], ['media-undo', { version, place: 'home-start', confirmed: 'yes' }],
    ['media-file', { file: '../draft.json' }], ['media-file', {}],
  ]) {
    const answer = await call(operation, body);
    assert.deepEqual([answer.status, answer.json], [400, { error: { code: 'invalid_request' } }], operation + ' ' + JSON.stringify(body));
  }
  assert.deepEqual(cms.calls, []);
});

test('the CMS\'s own refusals reach the owner, and nothing else it says', async t => {
  const cms = siteMediaBackend(), call = await editor(t, cms);
  for (const [code, status] of [['unsupported_file', 400], ['film_not_approved', 400], ['location_in_file', 400], ['file_too_large', 413]]) {
    cms.refuse('site-media-upload', code, status);
    const answer = await call('media-upload', film, { 'Content-Type': 'video/mp4' });
    assert.deepEqual([answer.status, answer.json], [status, { error: { code } }]);
  }
  cms.refuse('site-media-upload', 'secret detail', 500);
  assert.deepEqual((await call('media-upload', film, { 'Content-Type': 'video/mp4' })).json, { error: { code: 'platform_unavailable' } });
  assert.deepEqual((await call('media-save', { version, place: 'home-start', media: picture('start') })).json, { error: { code: 'stale_version' } });
  const off = await editor(t);
  assert.deepEqual([(await off('media-read')).status, (await off('media-read')).json], [404, { error: { code: 'unknown_operation' } }]);
});

test('an upload needs the owner, the editor\'s own page and a file type the site shows', { timeout: 20_000 }, async t => {
  const cms = siteMediaBackend(), call = await editor(t, cms), type = { 'Content-Type': 'image/webp' };
  assert.equal((await call('media-upload', image, { ...type, Origin: 'https://evil.example' })).status, 403);
  assert.equal((await call('media-upload', image, { ...type, 'X-Requested-With': 'other' })).status, 403);
  assert.equal((await call('media-upload', image, { ...type, Cookie: '' })).status, 401);
  assert.equal((await call('media-upload', image, { 'Content-Type': 'image/svg+xml' })).status, 403);
  assert.equal((await call('media-upload', {})).status, 404);
  assert.equal((await call('media-save', image, type)).status, 403);
  // The server refuses by the announced size and reads nothing. Sending the file as well would race with its answer: on macOS
  // the closed connection then fails the request (EPIPE) before the 413 is read.
  assert.equal((await call('media-upload', Buffer.alloc(0), { ...type, 'Content-Length': 4 * 1024 * 1024 + 1 })).status, 413);
  const stranger = await editor(t, cms, { authy: { ...fakeAuthy, validate: async () => ({ sub: '66666666-6666-4666-8666-666666666602', authy_roles: [{ org: target.organizationId, role: 'admin' }] }) } });
  assert.equal((await stranger('media-read')).status, 401);
  assert.deepEqual(cms.calls, []);
  const page = await call.send('/backoffice/cms/platform/', undefined, {}, 'GET');
  assert.match(page.headers['content-security-policy'], /img-src 'self' blob:; media-src blob:; /);
});

test('an answer from the CMS is checked before the editor sees it', async t => {
  const media = picture('start');
  const view = siteMediaView({ version, canPublish: false, places: { 'home-start': { draft: media, published: { ...media, alt: {} }, canUndo: false },
    'home-later': { draft: media, canUndo: true } }, token: 'x' });
  assert.deepEqual(view, { version, canPublish: false, places: { 'home-start': { draft: media, canUndo: false } } });
  for (const broken of [null, {}, { version, places: {} }, { version: 'x', canPublish: true, places: {} }]) assert.equal(siteMediaView(broken), null);
  const html = await editor(t, undefined, { fetcher: async () => new Response('<html>', { headers: { 'Content-Type': 'text/html' } }) });
  for (const [operation, body] of [['media-read', {}], ['media-file', { file: 'c'.repeat(64) + '.webp' }]])
    assert.deepEqual((await html(operation, body)).json, { error: { code: 'platform_unavailable' } });
});

test('a missing place record cannot hide the other places', () => {
  const view = siteMediaView({ version, canPublish: false, places: { 'home-start': null, unknown: null, 'home-hero': { canUndo: true } } });
  assert.deepEqual(view.places, { 'home-hero': { canUndo: true } });
});

test('a private picture must match its extension and fit the picture limit', async t => {
  for (const [type, length] of [['video/mp4', 16], ['image/jpeg', 16], ['image/webp', 4 * 1024 * 1024 + 1]]) {
    const call = await editor(t, undefined, { fetcher: async () => new Response(Buffer.alloc(length), { headers: { 'Content-Type': type } }) });
    const result = await call('media-file', { file: 'a'.repeat(64) + '.webp' });
    assert.equal(result.status, 503);
    assert.deepEqual(result.json, { error: { code: 'platform_unavailable' } });
  }
});
