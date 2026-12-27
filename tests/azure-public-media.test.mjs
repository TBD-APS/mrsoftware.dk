import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { isMedia, mediaElement, mediaSlots } from '../cms/site-media-slots.mjs';
import { publicLocales } from '../tools/azure-locales.mjs';
import { renderAzureHomepage } from '../tools/azure-minimum-pages.mjs';
import { createPublicMedia } from '../tools/azure-public-media.mjs';
import { createAzurePublicOrigin } from '../tools/azure-public-origin.mjs';
import { renderAzureProductPage } from '../tools/azure-product-pages.mjs';
import { packageAzurePublic } from '../tools/package-azure-public.mjs';
import { picture, publishedList, siteMediaStorage } from './helpers/site-media-fixture.mjs';

const root = new URL('../', import.meta.url);
const snapshot = JSON.parse(await readFile(new URL('tools/azure-homepage-content.json', root), 'utf8'));
let folder, bundle;
before(async () => {
  folder = await mkdtemp(join(tmpdir(), 'public-media-'));
  bundle = join(folder, 'bundle');
  await packageAzurePublic(bundle, undefined, { profile: 'minimum' });
});
after(() => rm(folder, { recursive: true, force: true }));

async function site(t, storage, options) {
  const media = createPublicMedia({ ...storage.settings, ...options });
  const server = createAzurePublicOrigin(bundle, { profile: 'minimum', media, env: {} });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
  const origin = 'http://127.0.0.1:' + server.address().port;
  return (path, init) => fetch(origin + path, { redirect: 'manual', ...init });
}
const bundled = path => readFile(join(bundle, path, 'index.html'), 'utf8');

test('a published picture takes its place in every language, with the owner\'s words', async t => {
  const storage = siteMediaStorage(publishedList({ 'home-hero': picture('hero', { small: true }), 'home-start': picture('start'), 'tradey-hero': picture('tradey') }));
  const get = await site(t, storage);
  for (const [path, alt] of [['/da/', 'alt="hero på dansk"'], ['/', 'alt="hero in English"'], ['/sv/', 'alt="hero in English" lang="en"']]) {
    const html = await (await get(path)).text();
    assert.match(html, new RegExp(`<picture><source media="\\(max-width: 47.5rem\\)" srcset="/media/${storage.name('hero-small')}"><img class="minimum-own" src="/media/${storage.name('hero')}" width="1600" height="900" ${alt} fetchpriority="high"></picture>`), path);
    assert.doesNotMatch(html, /fetchpriority="high"[\s\S]*fetchpriority="high"/);
    assert.match(html, new RegExp(`<img class="minimum-media" src="/media/${storage.name('start')}"`));
    // The places nobody has filled stay out of the page.
    assert.doesNotMatch(html, /data-media|media-place|(?:Billede|Film) mangler/);
  }
  assert.match(await (await get('/da/products/tradey/')).text(), new RegExp('/media/' + storage.name('tradey')));
  assert.equal(await (await get('/da/products/roady/')).text(), await bundled('da/products/roady'));
  assert.match(await (await get('/da/', { headers: { Accept: 'text/markdown' } })).text(), /^# /);
});

test('a published file is served as itself, and only while it is published', async t => {
  const storage = siteMediaStorage(publishedList({ 'home-start': picture('start') }), { draft: Buffer.from('not published') });
  let now = 1_000_000;
  const get = await site(t, storage, { now: () => now });
  const shown = '/media/' + storage.name('start');
  const answer = await get(shown);
  assert.equal(answer.status, 200);
  assert.equal(answer.headers.get('content-type'), 'image/webp');
  assert.equal(answer.headers.get('cache-control'), 'no-store');
  assert.equal(answer.headers.get('x-content-type-options'), 'nosniff');
  assert.deepEqual(Buffer.from(await answer.arrayBuffer()), storage.bytes('start'));
  // A page is compressed on the way. The owner's files are compressed already, so they are sent as they are.
  const compressed = await get('/da/', { headers: { 'Accept-Encoding': 'br' } });
  assert.equal(compressed.headers.get('content-encoding'), 'br');
  assert.match(await compressed.text(), new RegExp('/media/' + storage.name('start')));
  assert.equal((await get(shown, { headers: { 'Accept-Encoding': 'br' } })).headers.get('content-encoding'), null);
  const head = await get(shown, { method: 'HEAD' });
  assert.equal(head.headers.get('content-length'), String(storage.bytes('start').length));
  for (const path of ['/media/' + storage.name('draft'), '/media/draft.json', '/media/published.json', '/media/', '/media/..%2fdraft.json', shown + '/'])
    assert.equal((await get(path)).status, 404, path);
  storage.publish(publishedList({}));
  now += 11_000;
  assert.equal((await get(shown)).status, 404);
  assert.equal(await (await get('/da/')).text(), await bundled('da'));
});

test('a film comes in parts, so a player can start and jump in it', async t => {
  const storage = siteMediaStorage(publishedList({ 'roady-film': picture('roady', { film: true }) }), {}, { filmSize: 9 * 1024 * 1024 });
  const get = await site(t, storage);
  const html = await (await get('/da/products/roady/')).text();
  const film = '/media/' + storage.name('roady-film', 'mp4');
  assert.match(html, new RegExp(`<video class="minimum-media" width="1600" height="900" poster="/media/${storage.name('roady')}" aria-label="roady på dansk" controls muted playsinline preload="none"><source src="${film}" type="video/mp4"></video>`));
  const whole = storage.bytes('roady-film'), part = 4 * 1024 * 1024;
  for (const [range, from, to] of [['bytes=0-', 0, part], ['bytes=0-0', 0, 1], ['bytes=0-1', 0, 2], [`bytes=${2 * part}-`, 2 * part, whole.length]]) {
    const answer = await get(film, { headers: { Range: range } });
    assert.equal(answer.status, 206, range);
    assert.equal(answer.headers.get('cache-control'), 'no-store');
    assert.equal(answer.headers.get('content-range'), `bytes ${from}-${to - 1}/${whole.length}`);
    assert.equal(answer.headers.get('content-length'), String(to - from));
    assert.ok(Buffer.from(await answer.arrayBuffer()).equals(whole.subarray(from, to)));
  }
  const all = await get(film);
  assert.equal(all.headers.get('accept-ranges'), 'bytes');
  assert.ok(Buffer.from(await all.arrayBuffer()).equals(whole));
  assert.equal((await get(film, { headers: { Range: 'bytes=99999999-' } })).status, 416);
});

test('a visitor who leaves in the middle of a film does not disturb the site', async t => {
  const storage = siteMediaStorage(publishedList({ 'roady-film': picture('roady', { film: true }) }), {}, { filmSize: 9 * 1024 * 1024 });
  const get = await site(t, storage);
  const url = (await get('/health')).url.replace('/health', '/media/' + storage.name('roady-film', 'mp4'));
  await new Promise((resolve, reject) => {
    const call = request(url, response => response.once('data', () => { call.destroy(); resolve(); }));
    call.on('error', error => (error.code === 'ECONNRESET' ? resolve() : reject(error))).end();
  });
  assert.equal((await get('/da/')).status, 200);
});

test('without a usable answer from the container the site shows its own bundled pictures', async t => {
  for (const fail of [storage => storage.fail('list'), storage => storage.fail('token'), storage => storage.publish('{'), storage => storage.publish(JSON.stringify(publishedList({ 'home-hero': picture('hero') })) + ' '.repeat(256 * 1024)), storage => storage.publish({ schemaVersion: 'site-media-v2' })]) {
    const storage = siteMediaStorage(publishedList({ 'home-hero': picture('hero') }));
    fail(storage);
    const get = await site(t, storage);
    assert.equal(await (await get('/da/')).text(), await bundled('da'));
    assert.equal((await get('/media/' + storage.name('hero'))).status, 404);
  }
  const storage = siteMediaStorage(publishedList({ 'home-hero': picture('hero') }));
  const get = await site(t, storage);
  storage.fail('files');
  assert.equal((await get('/media/' + storage.name('hero'))).status, 503);
});

test('the site asks with its own identity, keeps the token and reads the list at most every ten seconds', async t => {
  let now = 1_000_000;
  const storage = siteMediaStorage(publishedList({ 'home-hero': picture('hero') }), {}, { now: () => now });
  const get = await site(t, storage, { now: () => now });
  await Promise.all([get('/da/'), get('/'), get('/da/')]);
  assert.deepEqual(storage.count(), { token: 1, list: 1 });
  now += 11_000;
  await get('/da/');
  assert.deepEqual(storage.count(), { token: 1, list: 2 });
  now += 60 * 60_000;
  await get('/da/');
  assert.deepEqual(storage.count(), { token: 2, list: 3 });
});

test('a token without a readable expiry is not kept', async t => {
  let now = 1_000_000;
  const storage = siteMediaStorage(publishedList({ 'home-hero': picture('hero') }), {}, { now: () => now });
  const get = await site(t, storage, { now: () => now });
  storage.fail('expiry');
  assert.equal(await (await get('/da/')).text(), await bundled('da'));
  storage.recover();
  now += 11_000;
  assert.match(await (await get('/da/')).text(), new RegExp(storage.name('hero')));
  assert.equal(storage.count().token, 2);
});

test('only the container\'s own keyless address and the site\'s identity are accepted', () => {
  const { settings } = siteMediaStorage(publishedList({}));
  for (const container of ['http://account.blob.core.windows.net/website-cms-media', settings.container + '?sig=x', 'https://example.test/website-cms-media', undefined])
    assert.throws(() => createPublicMedia({ ...settings, container }), /own HTTPS address/);
  assert.throws(() => createPublicMedia({ ...settings, clientId: 'me' }), /own identity/);
  assert.throws(() => createPublicMedia({ ...settings, identity: {} }), /own identity/);
});

test('the site leaves out what does not fit its place', () => {
  const good = picture('x');
  assert.ok(isMedia('home-hero', good));
  for (const [id, media] of [
    ['home-unknown', good], ['home-demo', good], ['home-hero', picture('x', { film: true })],
    ['home-hero', { ...good, alt: { da: 'Kun dansk' } }], ['home-hero', { ...good, alt: { da: '<b>', en: 'x' } }],
    ['home-hero', { ...good, picture: { ...good.picture, file: '../draft.json' } }], ['home-hero', { ...good, picture: { ...good.picture, width: 0 } }],
    ['home-hero', { ...good, url: 'https://example.test' }], ['home-hero', null],
  ]) assert.equal(isMedia(id, media), false, id + ' ' + JSON.stringify(media));
});

test('every place can be filled on every page, and quotes in a description stay text', () => {
  const media = Object.fromEntries(mediaSlots.map(slot => [slot.id, picture(slot.id, { film: slot.kind === 'video' })]));
  media['home-hero'].alt.da = 'Kassen "nr. 1" & remmen';
  for (const locale of publicLocales) {
    for (const [page, html] of [['home', renderAzureHomepage(locale, snapshot, { media })],
      ...['tradey', 'producey', 'shippy', 'roady'].map(id => [id, renderAzureProductPage(locale, id, snapshot, { media })])]) {
      for (const slot of mediaSlots.filter(item => item.page === page)) assert.ok(html.includes(mediaElement(slot.id, media[slot.id], { locale })), locale + ' ' + slot.id);
      assert.doesNotMatch(html, /data-media/);
    }
  }
  assert.match(renderAzureHomepage('da', snapshot, { media }), /alt="Kassen &quot;nr\. 1&quot; &amp; remmen"/);
});
