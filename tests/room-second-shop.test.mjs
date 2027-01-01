import { test } from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { once } from 'node:events';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { projectRoomModules, readRoomModulesPublished, withRoomTextCms } from '../cms/platform-cms.mjs';
import { reviewedShops, roomShopFor, roomShopPage, roomShops, theRoom, websiteCmsClient } from '../cms/room-shops.mjs';
import { danishAlone, danishTwice, hasEnglish, roomDraftFrameSource, validRoomGroups } from '../cms/room-browser/room-contract.js';
import { createAzurePlatformCmsOrigin } from '../tools/azure-platform-cms-origin.mjs';
import { packageRoomCmsBrowser } from '../tools/package-azure-platform-cms-room.mjs';
import { ownerAuthy, packageShop, secondCms, secondShop, settingsFor, shops } from './helpers/room-second-shop.mjs';

const source = fileURLToPath(new URL('../cms/room-browser/', import.meta.url));
const contract = JSON.parse(await readFile(new URL('./fixtures/room-modules-v6.json', import.meta.url), 'utf8'));
const { groups } = contract;
const document = secondShop.page.document;
const context = { organizationId: secondShop.organization, applicationId: 'shoppy', installationId: secondShop.installation,
  catalogueVersion: secondShop.catalogueVersion };

function editor(shop = secondShop, cms = secondCms(shop), env = settingsFor(shop), authy = ownerAuthy(shop)) {
  const handle = withRoomTextCms(() => new Response(null, { status: 404 }),
    { authy, backendOrigin: settingsFor(shop).PLATFORM_CMS_PRIVATE_BACKEND, fetcher: cms.fetcher, shop });
  const send = (operation, body = {}) => handle(new Request(shop.cmsOrigin + '/api/cms/room/' + operation, { method: 'POST', body: JSON.stringify(body),
    headers: { Origin: shop.cmsOrigin, 'X-Requested-With': 'MRSoftware', 'Content-Type': 'application/json', Cookie: '__Host-room-cms=owner' } }), env);
  return { cms, send };
}
const code = async response => [response.status, (await response.json()).error?.code];

test('a shop never shares what decides whose drafts open', () => {
  const other = change => reviewedShops([theRoom, { ...secondShop, ...change }]);
  const page = change => other({ page: { ...secondShop.page, ...change } });
  assert.equal(shops.length, 3);
  assert.deepEqual(roomShops, [theRoom]);
  for (const change of [{ installation: theRoom.installation }, { client: theRoom.client }, { client: websiteCmsClient },
    { owner: theRoom.client }, { shopClient: theRoom.owner }, { organization: secondShop.installation }, { installation: 'not-an-id' }])
    assert.throws(() => other(change), /canonical identifier/, JSON.stringify(change));
  for (const change of [{ cmsOrigin: theRoom.cmsOrigin }, { cmsOrigin: 'https://cms.theroom.mrsoftware.dk' }, { cmsOrigin: 'http://cms.second-shop.test' },
    { formerOrigins: ['https://hernordic.com'] }]) assert.throws(() => other(change), /exact https origins/);
  assert.throws(() => page({ origin: 'https://theroom.mrsoftware.dk' }), /exact https origins/);
  assert.throws(() => page({ site: 'the-room' }), /key must be its own/);
  assert.throws(() => page({ text: { headline: 'cms_3c4d5e6f' } }), /text fields are required/);
  // English must be left out of a Danish shop, and a shop with both languages must have both.
  assert.throws(() => page({ groups: { hair: { da: 'Hår', en: 'Hair' } } }), /captions and product groups/);
  assert.throws(() => page({ danishOnly: undefined }), /captions and product groups/);
  assert.throws(() => page({ groups: {} }), /captions and product groups/);
  assert.throws(() => page({ labels: { da: { menuProducts: 'Varer' } } }), /captions and product groups/);
  assert.throws(() => page({ labels: null }), /captions and product groups/);
  // The groups are ordered on the page that holds the captions.
  assert.throws(() => page({ labels: undefined }), /set or left out/);
  assert.throws(() => page({ realPage: true }), /set or left out/);
});

test('another shop sharing the Room organization stays owner-only until its own staff policy is reviewed', async () => {
  const subject = '55555555-5555-4555-8555-555555555555';
  const env = settingsFor(secondShop);
  for (const role of ['employee', 'admin']) {
    const authy = { ...ownerAuthy(secondShop), validate: async () => ({ sub: subject, authy_roles: [{ org: theRoom.organization, role }] }) };
    const { cms, send } = editor(secondShop, secondCms(), env, authy);
    assert.deepEqual(await code(await send('open')), [401, 'sign_in_required']);
    assert.equal(cms.calls.length, 0);
  }
  const { send } = editor();
  const opened = await (await send('open')).json();
  assert.equal(opened.canReviewLocales, false);
  assert.equal(opened.canPublish, true);
});

test('the settings pick the shop, and unknown ones never pick another', () => {
  assert.equal(roomShopFor(settingsFor(secondShop), shops), secondShop);
  assert.equal(roomShopFor(settingsFor(theRoom), shops), theRoom);
  assert.equal(roomShopFor({ PLATFORM_CMS_INSTALLATION_ID: '55555555-5555-4555-8555-555555555555' }, shops), theRoom);
  assert.equal(roomShopFor(settingsFor(secondShop)), theRoom);
});

test('nothing a visitor can fetch names an owner, an organization or a client', async () => {
  const files = (await readdir(source)).filter(name => /\.(?:js|html|css)$/.test(name));
  assert.ok(files.includes('room-contract.js'));
  const page = await readFile(join(source, 'index.html'), 'utf8');
  const texts = [...await Promise.all(files.map(name => readFile(join(source, name), 'utf8'))), roomShopPage(page, secondShop)];
  for (const { owner, organization, client, shopClient, installation } of shops)
    for (const id of [owner, organization, client, shopClient, installation]) assert.ok(!texts.some(text => text.includes(id)), id);
});

test('one image serves each shop its own editor, and HER NORDIC gets its page unchanged', async t => {
  const folder = await mkdtemp(join(tmpdir(), 'room-shops-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const bundle = join(folder, 'bundle');
  await packageRoomCmsBrowser(source, bundle);
  const open = async (shop, change = {}) => {
    const server = await createAzurePlatformCmsOrigin(bundle, { ...settingsFor(shop), ...change }, { authy: ownerAuthy(shop), shops,
      readInstallation: async key => key === 'shoppy/the-room-prod' ? { key, hosting: { origin: 'https://room-shop.example' } } : null,
      fetcher: async url => String(url).endsWith('/api/cms/room-modules-published') ? Response.json(contract) : assert.fail('Unexpected ' + url) });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(() => server.close());
    return (path, host = new URL(shop.cmsOrigin).host) => new Promise((resolve, reject) => {
      request({ host: '127.0.0.1', port: server.address().port, path, headers: { Host: host, Cookie: '__Host-room-cms=owner', Accept: 'application/json' } }, response => {
        const parts = [];
        response.on('data', part => parts.push(part));
        response.on('end', () => resolve({ status: response.statusCode, headers: response.headers, body: Buffer.concat(parts) }));
      }).on('error', reject).end();
    });
  };
  const first = await open(theRoom), second = await open(secondShop);
  const before = await first('/cms/');
  const nordic = before.body.toString('utf8');
  assert.match(nordic, /data-room-installation="/);
  assert.match(nordic, /https:\/\/room-shop\.example/);
  assert.doesNotMatch(nordic, /ca-shoppy|rg-shoppy/);
  assert.doesNotMatch(nordic, /data-room-shop=/);
  assert.match(before.headers['content-security-policy'], /frame-src https:\/\/hernordic\.com;/);

  const page = await second('/cms/');
  const html = page.body.toString('utf8');
  assert.equal(page.status, 200);
  assert.match(html, /<title>Anden Butik kladde<\/title>/);
  assert.match(html, /<body data-room-installation="[^"]*" data-site="second-shop" data-danish-only data-room-shop="/);
  assert.doesNotMatch(html, /HER NORDIC|hernordic|the-room"/);
  const [, described] = /data-room-shop="([^"]*)"/.exec(html);
  assert.deepEqual(JSON.parse(described.replace(/&#(\d+);/g, (_, sign) => String.fromCharCode(sign))), secondShop.page);
  assert.match(page.headers['content-security-policy'], /frame-src https:\/\/second-shop\.test;/);

  // The two shops do not answer for each other, and the old address belongs to HER NORDIC alone.
  assert.equal((await second('/cms/', 'cms.hernordic.com')).status, 404);
  assert.equal((await first('/cms/', 'cms.second-shop.test')).status, 404);
  assert.equal((await first('/cms/', 'cms.theroom.mrsoftware.dk')).status, 302);
  assert.equal((await second('/cms/', 'cms.theroom.mrsoftware.dk')).status, 404);
  const published = await second('/api/cms/room-modules-published');
  assert.equal(published.headers['access-control-allow-origin'], 'https://second-shop.test');
  assert.deepEqual(JSON.parse(published.body), contract);
  assert.equal((await first('/api/cms/room-modules-published')).status, 404);

  // Settings from two shops never start a working editor.
  const theirs = settingsFor(theRoom);
  await assert.rejects(open(secondShop, { PLATFORM_CMS_PRIVATE_BACKEND: theirs.PLATFORM_CMS_PRIVATE_BACKEND,
    ROOM_CMS_PRIVATE_BACKEND_SHA256: theirs.ROOM_CMS_PRIVATE_BACKEND_SHA256 }), /exact private CMS origin/);
  for (const name of ['PLATFORM_CMS_AUTHY_CLIENT_ID', 'PLATFORM_CMS_CATALOGUE_VERSION', 'AUTHY_CLIENT_ID']) {
    const mixed = await open(secondShop, { [name]: theirs[name] }).then(send => send('/cms/').then(answer => answer.status), () => 'refused');
    assert.ok(mixed === 503 || mixed === 'refused', name + ' ' + mixed);
  }
});

test('the page description cannot close its attribute', () => {
  const html = '<title>HER NORDIC</title><body data-site="the-room">';
  const brand = `A&B "<script>'$&`;
  const page = roomShopPage(html, { page: { ...secondShop.page, brand } });
  assert.equal(page.match(/</g).length, 3);
  assert.doesNotMatch(page, /HER NORDIC|<script/);
  const [, described] = /data-room-shop="([^"]*)"/.exec(page);
  assert.equal(JSON.parse(described.replace(/&#(\d+);/g, (_, sign) => String.fromCharCode(sign))).brand, brand);
  assert.throws(() => roomShopPage('<body>', secondShop), /does not name its shop/);
});

test('a Danish shop with product groups saves, publishes and rolls back without a word of English', async () => {
  const { cms, send } = editor();
  const opened = await (await send('open')).json();
  assert.equal(opened.canReviewLocales, false);
  assert.equal(opened.domain, 'second-shop.test');
  const base = { context, document };
  const read = await (await send('room-modules-read', base)).json();
  assert.deepEqual(read.groupKeys, ['grooming', 'hair', 'wellness']);
  const labels = { da: secondShop.page.labels.da };
  const blocks = [{ id: '33333333-3333-4333-8333-333333333333', kind: 'story', da: { heading: 'Ny', body: 'Tekst' } }];
  const draft = { ...base, expectedVersion: null, includesV5: true, blocks, labels, groups };
  const saved = await (await send('room-modules-draft', draft)).json();
  assert.deepEqual(cms.calls.at(-1), { operation: 'room-modules-draft', input: { expectedVersion: null, includesV5: true, labels, groups, blocks } });
  assert.deepEqual(saved.draft.groups, groups);

  const written = () => cms.calls.filter(call => call.operation === 'room-modules-draft').length;
  const before = written();
  const { groups: left, ...without } = draft;
  assert.deepEqual(await code(await send('room-modules-draft', without)), [400, 'invalid_request']);
  const [first, ...rest] = groups;
  for (const wrong of [{ groups: null }, { groups: [first, first] }, { groups: [{ ...first, key: 'Hår' }] }, { groups: [{ ...first, products: ['1'] }] },
    { groups: [{ ...first, da: { name: ' ', text: '' } }] }, { groups: [{ ...first, da: { name: 'Hår', text: 'a\nb' } }] },
    { groups: [{ ...first, inMenu: 'yes' }, ...rest] }])
    assert.deepEqual(await code(await send('room-modules-draft', { ...draft, ...wrong })), [400, 'invalid_content'], JSON.stringify(wrong));
  for (const english of [{ blocks: danishTwice(blocks) }, { labels: danishTwice(labels) }, { groups: danishTwice(groups) }])
    assert.deepEqual(await code(await send('room-modules-draft', { ...draft, ...english })), [400, 'invalid_request']);
  assert.equal(written(), before);

  const release = { ...base, includesV5: true, includesLabels: true, confirmed: true };
  const live = await (await send('room-modules-publish', { ...release, expectedVersion: saved.version, revision: saved.draft.revision })).json();
  assert.deepEqual(cms.published().groups, groups);
  const undone = await send('room-modules-rollback', { ...release, expectedVersion: live.version, revision: live.publishedRevision });
  assert.equal(undone.status, 200);
  assert.equal(cms.published(), null);
  for (const operation of ['translate', 'locale-proposal', 'locale-review-read', 'locale-review-edit', 'locale-review-record'])
    assert.deepEqual(await code(await send(operation, { ...base, locale: 'sv' })), [404, 'unknown_operation'], operation);
});

test('the second shop is shown from its own address, in Danish', async () => {
  const { cms, send } = editor();
  const base = { context, document };
  const view = await (await send('room-site-preview', base)).json();
  assert.equal(view.profile.shopOrigin, 'https://second-shop.test');
  assert.deepEqual(view.profile.pages[0].sections, ['hero', 'groups', 'modules']);
  assert.deepEqual(view.products.da.map(item => item.name), ['Skægtrimmer']);
  assert.equal(hasEnglish(view), false);
  const read = cms.calls.flatMap(call => call.shop ?? []);
  assert.ok(read.includes('/api/shop/second-shop/cms/site'));
  assert.equal(read.some(path => path.includes('locale=en')), false);
  assert.equal((await send('room-product-preview', { ...base, locale: 'en', useProfile: true })).status, 400);
  const product = await (await send('room-product-preview', { ...base, locale: 'da', useProfile: true })).json();
  assert.equal(product.name, 'Skægtrimmer');
  // Without a profile there is no product to fall back to. HER NORDIC's blender is never shown as this shop's.
  const count = cms.calls.length;
  assert.equal((await send('room-product-preview', { ...base, locale: 'da' })).status, 503);
  assert.equal(cms.calls.slice(count).some(call => call.shop?.includes('storefront')), false);
});

test('a shop with a fixed menu publishes sections alone, and its own page is never framed', async () => {
  const { cms, send } = editor(packageShop);
  const base = { context: { organizationId: packageShop.organization, applicationId: 'shoppy', installationId: packageShop.installation,
    catalogueVersion: packageShop.catalogueVersion }, document: packageShop.page.document };
  const blocks = [{ id: '33333333-3333-4333-8333-333333333333', kind: 'story', da: { heading: 'Ny', body: 'Tekst' } },
    { id: '33333333-3333-4333-8333-333333333334', kind: 'imageText', da: { heading: 'Holdet', body: 'Tekst' },
      images: [{ preset: 'team', alt: { da: 'To kolleger på lageret' } }] }];
  const draft = { ...base, expectedVersion: null, includesV5: true, blocks };
  assert.deepEqual(await code(await send('room-modules-draft', { ...draft, labels: secondShop.page.labels })), [400, 'invalid_content']);
  assert.deepEqual(await code(await send('room-modules-draft', { ...draft, groups })), [400, 'invalid_request']);
  assert.equal(cms.calls.some(call => call.operation === 'room-modules-draft'), false);
  const saved = await (await send('room-modules-draft', draft)).json();
  const live = await send('room-modules-publish', { ...base, includesV5: true, confirmed: true, expectedVersion: saved.version, revision: saved.draft.revision });
  assert.equal(live.status, 200);
  assert.deepEqual(cms.published().blocks, blocks);

  const layout = { schemaVersion: 'room-modules-v6', installationId: packageShop.installation, document: packageShop.page.document,
    revision: saved.draft.revision, blocks };
  assert.deepEqual(projectRoomModules(layout, packageShop), layout);
  assert.equal(projectRoomModules({ ...layout, labels: secondShop.page.labels }, packageShop), null);
  const view = await (await send('room-site-preview', base)).json();
  assert.deepEqual(view.profile.pages.map(page => page.sections), [['hero', 'packages', 'modules']]);
  assert.equal(roomDraftFrameSource('https://package-shop.test', packageShop.page), "'none'");
  assert.equal(roomDraftFrameSource('https://second-shop.test', secondShop.page), 'https://second-shop.test');
});

test('an editor stops when the CMS knows the shop differently', async () => {
  for (const change of [{ danishOnly: undefined }, { groupKeys: undefined }]) {
    const { cms, send } = editor();
    Object.assign(cms.layout, change);
    assert.deepEqual(await code(await send('room-modules-read', { context, document })), [409, 'stale_installation']);
  }
});

test('HER NORDIC takes no product groups and publishes no v6', async () => {
  const calls = [];
  const { send } = editor(theRoom, { fetcher: async (url, init) => {
    const operation = String(url).split('/').at(-1);
    calls.push(operation);
    return Response.json(operation === 'sites' ? { sites: [{ target: { organizationId: theRoom.organization, applicationId: 'shoppy',
      installationId: theRoom.installation }, domains: ['theroom.mrsoftware.dk'], catalogueVersion: theRoom.catalogueVersion,
    permissions: ['read', 'edit', 'publish'] }] } : { version: JSON.parse(init.body).expectedVersion });
  } });
  const base = { context: { organizationId: theRoom.organization, applicationId: 'shoppy', installationId: theRoom.installation,
    catalogueVersion: theRoom.catalogueVersion }, document: 'page-room-home', expectedVersion: null, blocks: [] };
  assert.deepEqual(await code(await send('room-modules-draft', { ...base, groups: danishTwice(groups) })), [400, 'invalid_request']);
  assert.equal(calls.includes('room-modules-draft'), false);
  assert.equal((await send('room-modules-draft', base)).status, 200);
  const theirs = { ...danishTwice(contract), installationId: theRoom.installation, document: 'page-room-home' };
  assert.equal(projectRoomModules(theirs), null);
  assert.equal(projectRoomModules({ ...theirs, schemaVersion: 'room-modules-v5' }), null);
});

test('the public v6 layout is the CMS contract and nothing else', async () => {
  assert.deepEqual(projectRoomModules(contract, secondShop), contract);
  assert.deepEqual(projectRoomModules({ ...contract, groups: [] }, secondShop), { ...contract, groups: [] });
  const labelled = { ...contract, labels: secondShop.page.labels };
  assert.deepEqual(projectRoomModules(labelled, secondShop), labelled);
  const { groups: left, ...without } = contract;
  for (const wrong of [without, danishTwice(contract), { ...contract, schemaVersion: 'room-modules-v5' }, { ...contract, draft: {} },
    { ...contract, installationId: theRoom.installation }, { ...contract, document: 'page-room-home' },
    { ...contract, groups: [groups[0], groups[0]] }, { ...contract, groups: [{ ...groups[0], url: '/x' }] }])
    assert.equal(projectRoomModules(wrong, secondShop), null);
  const backend = settingsFor(secondShop).PLATFORM_CMS_PRIVATE_BACKEND;
  const answer = await readRoomModulesPublished(async () => Response.json(contract), backend, undefined, 'application/json',
    'https://hernordic.com', { ROOM_SHOP: secondShop });
  assert.equal(answer.status, 200);
  assert.equal(answer.headers.get('access-control-allow-origin'), 'https://second-shop.test');
});

test('Danish stands in both languages inside the editor and alone outside it', () => {
  const twice = danishTwice(contract);
  assert.equal(validRoomGroups(twice.groups), true);
  assert.equal(validRoomGroups(contract.groups), false);
  assert.deepEqual(twice.blocks[0].images[0].alt, { da: 'Produktet på et bord', en: 'Produktet på et bord' });
  assert.deepEqual(danishAlone(twice), contract);
  assert.equal(hasEnglish(twice), true);
  assert.equal(hasEnglish(contract), false);
  for (const value of [null, undefined, 'en', 0, [], ['en']]) assert.equal(hasEnglish(value), false);
});
