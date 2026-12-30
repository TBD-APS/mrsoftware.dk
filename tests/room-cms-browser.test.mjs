import { createHash } from 'node:crypto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { cp, mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { packageRoomCmsBrowser, readRoomPreview, roomPreviewSource } from '../tools/package-azure-platform-cms-room.mjs';
import { vendorRoomPreview } from '../tools/vendor-room-preview.mjs';
import { applyRoomTranslation, rememberRoomRelease, roomCmsRequest, roomDraftContent, roomDraftRevision, roomMediaRequest, roomPreviewCopy, roomRollbackTarget, roomTexts, roomTranslationRequest } from '../cms/room-browser/room-editor.js';
import { createAzurePlatformCmsOrigin } from '../tools/azure-platform-cms-origin.mjs';
import { projectRoomModules, readRoomMedia, readRoomModulesPublished, roomCmsClient, roomCmsOrigin, roomInstallationId,
  roomOwnerId, roomShopLegacyOrigin, roomShopOrigin, withRoomTextCms } from '../cms/platform-cms.mjs';

const source = fileURLToPath(new URL('../cms/room-browser/', import.meta.url));
const catalogue = 'dff828e197c75e55bfe0280a8f771ae709afad1cc8ea84fe6bc81cd043a27c63';
const record = {
  catalogueVersion: catalogue,
  version: '11111111-1111-4111-8111-111111111111',
  fields: [
    { id: 'cms_2b3zvb6f', label: 'Forsideoverskrift', kind: 'plain', maxLength: 1200, defaults: { da: { text: 'Dansk overskrift' }, en: { text: 'English heading' } } },
    { id: 'cms_a6d8pmjn', label: 'Forsideindledning', kind: 'plain', maxLength: 1200, defaults: { da: { text: 'Dansk indledning' }, en: { text: 'English intro' } } },
    { id: 'not-a-field', kind: 'plain' },
    { id: 'cms_2b3zvb6f', kind: 'rich' },
  ],
};

test('the public module relay emits only the versioned published Room layout', async () => {
  const id = '11111111-1111-4111-8111-111111111111';
  const copy = { heading: 'Title', body: 'Text' };
  const block = { id, kind: 'story', da: copy, en: copy };
  const value = { schemaVersion: 'room-modules-v1', installationId: roomInstallationId, document: 'page-room-home',
    revision: id, blocks: [block] };
  assert.deepEqual(projectRoomModules(value), value);
  assert.equal(projectRoomModules({ ...value, draft: {} }), null);
  assert.equal(projectRoomModules({ ...value, installationId: id }), null);
  assert.equal(projectRoomModules({ ...value, blocks: [block, block] }), null);
  assert.equal(projectRoomModules({ ...value, blocks: [{ ...block, link: '/checkout' }] }), null);
  const backend = 'https://ca-the-room-cms-prod.internal.fixture1.swedencentral.azurecontainerapps.io';
  const response = await readRoomModulesPublished(async (url, init) => {
    assert.equal(String(url), backend + '/api/cms/room-modules-published');
    assert.equal(init.credentials, 'omit');
    assert.equal(init.redirect, 'manual');
    assert.equal(Object.hasOwn(init.headers, 'Authorization'), false);
    return Response.json(value);
  }, backend);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('access-control-allow-origin'), roomShopOrigin());
  assert.deepEqual(await response.json(), value);
});

test('the Room draft keeps the two plain text fields', () => {
  const texts = roomTexts(record);
  assert.deepEqual(texts.map(text => text.id), ['cms_2b3zvb6f', 'cms_a6d8pmjn']);
  assert.equal(texts[0].values.da, 'Dansk overskrift');
  const content = roomDraftContent(catalogue, texts, {
    cms_2b3zvb6f: { da: 'Ny overskrift', en: 'New heading' },
    cms_a6d8pmjn: { da: 'Ny indledning', en: 'New intro' },
  });
  assert.equal(content.schemaVersion, 'v2');
  assert.equal(content.catalogueVersion, catalogue);
  assert.deepEqual(content.da.fields.cms_2b3zvb6f, { kind: 'plain', text: 'Ny overskrift' });
  assert.equal(content.en.fields.cms_a6d8pmjn.text, 'New intro');
  assert.equal(content.da.fields['not-a-field'], undefined);
});

test('the Room editor keeps reading a transient draft while the CMS starts, and replays nothing else', async () => {
  const { openWaitMs, roomCmsRequest } = await import('../cms/room-browser/room-editor.js');
  const expected = { record };
  const failed = () => new Response('Temporarily unavailable', { status: 503 });
  // Each try costs the origin's six seconds, as it does while a stopped CMS starts.
  const clock = () => {
    let time = 0, waits = 0;
    return { now: () => time, pause: async ms => { time += ms; }, onWait: () => { waits += 1; },
      spend: () => { time += 6000; }, get time() { return time; }, get waits() { return waits; } };
  };
  for (const firstFailure of [failed, () => { throw new TypeError('Fixture: failed to fetch'); }]) {
    const paths = [];
    const result = await roomCmsRequest('open', {}, async (path, request) => {
      paths.push(path);
      assert.equal(request.credentials, 'same-origin');
      assert.equal(request.redirect, 'error');
      return paths.length === 1 ? firstFailure() : Response.json(expected);
    }, { pause: async () => {} });
    assert.deepEqual(result, expected);
    assert.deepEqual(paths, ['/api/cms/room/open', '/api/cms/room/open']);
  }
  // A CMS that answers after about half a minute opens the draft without an error.
  const starting = clock();
  let calls = 0;
  assert.deepEqual(await roomCmsRequest('open', {}, async () => {
    ++calls;
    starting.spend();
    return starting.time < 34_000 ? failed() : Response.json(expected);
  }, starting), expected);
  assert.deepEqual([calls, starting.waits], [5, 4]);
  // A CMS that never answers still ends with an error inside the wait.
  const stopped = clock();
  calls = 0;
  await assert.rejects(roomCmsRequest('open', {}, async () => { ++calls; stopped.spend(); return failed(); }, stopped), /platform_unavailable/);
  assert.deepEqual([calls, stopped.waits], [10, 9]);
  assert.ok(stopped.time > 60_000 && stopped.time < openWaitMs + 6000, String(stopped.time));
  // A failed connection, which is also how a blocked redirect ends, gets one quick retry and no wait.
  const refused = clock();
  calls = 0;
  await assert.rejects(roomCmsRequest('open', {}, async () => { ++calls; throw new TypeError('Fixture: failed to fetch'); }, refused), /platform_unavailable/);
  assert.deepEqual([calls, refused.waits], [2, 0]);
  for (const operation of ['draft', 'publish-room', 'rollback-room']) {
    calls = 0;
    await assert.rejects(roomCmsRequest(operation, {}, async () => { ++calls; return failed(); }, { pause: async () => {} }), /platform_unavailable/);
    assert.equal(calls, 1);
  }
  for (const [status, code] of [[403, 'forbidden'], [409, 'stale_catalogue']]) {
    calls = 0;
    await assert.rejects(roomCmsRequest('open', {}, async () => { ++calls; return Response.json({ error: { code } }, { status }); }), new RegExp(code));
    assert.equal(calls, 1);
  }
  const expired = [];
  await assert.rejects(roomCmsRequest('open', {}, async path => {
    expired.push(path);
    return path === '/auth/room-cms/refresh' ? new Response(null, { status: 403 })
      : Response.json({ error: { code: 'sign_in_required' } }, { status: 401 });
  }), /sign_in_required/);
  assert.deepEqual(expired, ['/api/cms/room/open', '/auth/room-cms/refresh']);
});

test('the Room editor renews an expired session and repeats the same draft once', async () => {
  const body = { context: { catalogueVersion: catalogue }, document: 'page-room-home', blocks: [] };
  const saved = { version: '11111111-1111-4111-8111-111111111111', draft: null };
  const calls = [];
  const result = await roomCmsRequest('room-modules-draft', body, async (path, init) => {
    calls.push({ path, init });
    if (path === '/auth/room-cms/refresh') return new Response(null, { status: 204 });
    return calls.filter(call => call.path.endsWith('/room-modules-draft')).length === 1
      ? Response.json({ error: { code: 'sign_in_required' } }, { status: 401 })
      : Response.json(saved);
  });
  assert.deepEqual(result, saved);
  assert.deepEqual(calls.map(call => call.path), [
    '/api/cms/room/room-modules-draft', '/auth/room-cms/refresh', '/api/cms/room/room-modules-draft',
  ]);
  assert.equal(calls[0].init.body, JSON.stringify(body));
  assert.equal(calls[2].init.body, calls[0].init.body);
  assert.equal(calls[1].init.method, 'POST');
  assert.equal(calls[1].init.credentials, 'same-origin');
  assert.equal(calls[1].init.cache, 'no-store');
  assert.equal(calls[1].init.redirect, 'error');
  assert.equal(calls[1].init.headers['X-Requested-With'], 'MRSoftware');
  assert.ok(calls[1].init.signal instanceof AbortSignal);
});

test('the Room editor keeps the original sign-in error when renewal is refused', async () => {
  const refused = [
    ['HTTP 200', () => new Response(null, { status: 200 })],
    ['HTTP 401', () => new Response(null, { status: 401 })],
    ['HTTP 403', () => new Response(null, { status: 403 })],
    ['HTTP 503', () => new Response(null, { status: 503 })],
    ['a network failure', () => { throw new TypeError('Fixture: refresh failed'); }],
  ];
  for (const [name, refresh] of refused) {
    const paths = [];
    await assert.rejects(roomCmsRequest('room-modules-draft', { text: 'Bevaret' }, async path => {
      paths.push(path);
      return path === '/auth/room-cms/refresh' ? refresh()
        : Response.json({ error: { code: 'sign_in_required' } }, { status: 401 });
    }), /sign_in_required/, name);
    assert.deepEqual(paths, ['/api/cms/room/room-modules-draft', '/auth/room-cms/refresh'], name);
  }
});

test('the Room editor does not renew again when the repeated request is still unauthorized', async () => {
  let drafts = 0;
  let renewals = 0;
  await assert.rejects(roomCmsRequest('room-modules-draft', {}, async path => {
    if (path === '/auth/room-cms/refresh') {
      ++renewals;
      return new Response(null, { status: 204 });
    }
    ++drafts;
    return Response.json({ error: { code: 'sign_in_required' } }, { status: 401 });
  }), /sign_in_required/);
  assert.equal(drafts, 2);
  assert.equal(renewals, 1);
});

test('simultaneous Room requests share one renewal and each repeat once', async () => {
  const operations = [];
  let renewals = 0;
  const fetcher = async path => {
    if (path === '/auth/room-cms/refresh') {
      ++renewals;
      await new Promise(resolve => setTimeout(resolve, 10));
      return new Response(null, { status: 204 });
    }
    operations.push(path);
    return operations.filter(item => item === path).length === 1
      ? Response.json({ error: { code: 'sign_in_required' } }, { status: 401 })
      : Response.json({ operation: path });
  };
  const result = await Promise.all([
    roomCmsRequest('room-modules-read', {}, fetcher),
    roomCmsRequest('room-media-list', {}, fetcher),
  ]);
  assert.deepEqual(result, [
    { operation: '/api/cms/room/room-modules-read' },
    { operation: '/api/cms/room/room-media-list' },
  ]);
  assert.equal(renewals, 1);
  assert.equal(operations.filter(path => path.endsWith('/room-modules-read')).length, 2);
  assert.equal(operations.filter(path => path.endsWith('/room-media-list')).length, 2);
});

test('a private Room media request renews an expired session and repeats once', async () => {
  const paths = [];
  const blob = await roomMediaRequest({ assetId: 'ast_' + 'a'.repeat(64) }, async path => {
    paths.push(path);
    if (path === '/auth/room-cms/refresh') return new Response(null, { status: 204 });
    return paths.filter(item => item.endsWith('/room-media-preview')).length === 1
      ? new Response(null, { status: 401 })
      : new Response(new Blob(['Mint']), { headers: { 'Content-Type': 'image/webp' } });
  });
  assert.equal(await blob.text(), 'Mint');
  assert.deepEqual(paths, [
    '/api/cms/room/room-media-preview', '/auth/room-cms/refresh', '/api/cms/room/room-media-preview',
  ]);
});

test('a translate request that never settles ends with translation_timeout', async () => {
  const { roomCmsRequest } = await import('../cms/room-browser/room-editor.js');
  const hanging = (path, request) => new Promise((resolve, reject) => {
    request.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
  });
  await assert.rejects(roomCmsRequest('translate', {}, hanging, { timeout: 20, timeoutCode: 'translation_timeout' }),
    /^Error: translation_timeout$/);
  const answered = await roomCmsRequest('translate', {}, async () => Response.json({ ok: true }),
    { timeout: 20, timeoutCode: 'translation_timeout' });
  assert.deepEqual(answered, { ok: true });
});

test('translation asks for the filled-in Danish text and is used only while that text is unchanged', () => {
  const texts = [{ id: 'cms_2b3zvb6f', maxLength: 120 }, { id: 'cms_a6d8pmjn', maxLength: 240 }];
  const values = { cms_2b3zvb6f: { da: 'Smoothies på lidt plads', en: 'Old' }, cms_a6d8pmjn: { da: '  ', en: 'Kept' } };
  const request = roomTranslationRequest(texts, values);
  assert.deepEqual(request, { ids: ['cms_2b3zvb6f'], body: { from: 'da', to: 'en', texts: ['Smoothies på lidt plads'] } });
  const answer = { from: 'da', to: 'en', translations: ['Smoothies in a small space'] };
  const next = applyRoomTranslation(request, values, answer);
  assert.deepEqual(next, { cms_2b3zvb6f: { da: 'Smoothies på lidt plads', en: 'Smoothies in a small space' }, cms_a6d8pmjn: { da: '  ', en: 'Kept' } });
  assert.equal(values.cms_2b3zvb6f.en, 'Old');
  const changed = { ...values, cms_2b3zvb6f: { da: 'Ny tekst', en: 'Old' } };
  assert.equal(applyRoomTranslation(request, changed, answer), null);
  assert.equal(applyRoomTranslation(request, values, { ...answer, to: 'de' }), null);
  assert.equal(applyRoomTranslation(request, values, { ...answer, translations: ['One', 'Two'] }), null);
  // A blank answer would clear English text the owner already has.
  assert.equal(applyRoomTranslation(request, values, { ...answer, translations: request.ids.map(() => '  ') }), null);
  assert.deepEqual(roomTranslationRequest(texts, { cms_2b3zvb6f: { da: '' }, cms_a6d8pmjn: { da: '' } }).ids, []);
});

test('the hero preview follows the language being edited', () => {
  const texts = roomTexts(record);
  const values = {
    cms_2b3zvb6f: { da: 'Ny overskrift', en: 'New heading' },
    cms_a6d8pmjn: { da: 'Ny indledning', en: 'New intro' },
  };
  const danish = roomPreviewCopy(texts, values, 'da');
  const english = roomPreviewCopy(texts, values, 'en');
  assert.equal(danish.headline, 'Ny overskrift');
  assert.equal(danish.lead, 'Ny indledning');
  assert.equal(danish.eyebrow, 'CREATE · MINI BLENDER MINT');
  assert.equal(danish.action, 'Se mintblenderen');
  assert.equal(english.headline, 'New heading');
  assert.equal(english.lead, 'New intro');
  assert.equal(english.body, 'The 400 ml cup keeps the blender compact on your countertop.');
  assert.equal(english.action, 'See the mint blender');
  assert.notEqual(danish.headline, english.headline);
  const untouched = roomPreviewCopy(texts, {}, 'en');
  assert.equal(untouched.headline, 'English heading');
  assert.equal(untouched.lead, 'English intro');
});

test('rollback offers the published revision before the current one', () => {
  const older = '22222222-2222-4222-8222-222222222222';
  const current = '33333333-3333-4333-8333-333333333333';
  const draft = '44444444-4444-4444-8444-444444444444';
  const saved = {
    publishedRevision: current,
    version: current,
    draft: { info: { id: draft } },
    audit: [
      { action: 'approve', revision: older },
      { action: 'publish', revision: older },
      { action: 'draft', revision: draft },
      { action: 'publish', revision: current },
    ],
  };
  assert.equal(roomDraftRevision(saved), draft);
  assert.equal(roomRollbackTarget(saved), older);
  assert.equal(roomRollbackTarget({ ...saved, publishedRevision: older }), null);
  assert.equal(roomDraftRevision({ draft: { info: { id: '00000000-0000-0000-0000-000000000000' } } }), null);
  const rolled = rememberRoomRelease(saved, 'rollback', { version: older, revision: older, publishedRevision: older });
  assert.equal(rolled.draft.info.id, draft);
  assert.equal(rolled.publishedRevision, older);
  assert.equal(roomRollbackTarget(rolled), null);
  const again = rememberRoomRelease(rolled, 'publish', { version: draft, revision: draft, publishedRevision: draft });
  assert.equal(again.publishedRevision, draft);
  assert.equal(roomRollbackTarget(again), older);
});

test('private shop previews project only bound public data and forward no session or draft', async () => {
  const backendOrigin = 'https://ca-the-room-cms-prod.internal.fixture1.swedencentral.azurecontainerapps.io';
  const target = { applicationId: 'shoppy', organizationId: '1f6cd8b0-dff1-4f38-94b0-073cc61c93eb', installationId: roomInstallationId };
  const context = {...target, catalogueVersion: catalogue};
  const site = {target, catalogueVersion: catalogue, domains: [new URL(roomShopLegacyOrigin).host], permissions: ['read']};
  const env = {
    BACKOFFICE_HOST: 'cms.hernordic.com', PLATFORM_CMS_ENABLED: 'true', ROOM_CMS_BROWSER: 'true',
    ROOM_CMS_OWNER_OBJECT_ID: roomOwnerId, AUTHY_CLIENT_ID: '07f7a70a-bb65-47a9-9bb1-267d20a82461',
    PLATFORM_CMS_AUTHY_CLIENT_ID: roomCmsClient, PLATFORM_CMS_ORGANIZATION_ID: target.organizationId,
    PLATFORM_CMS_INSTALLATION_ID: roomInstallationId, PLATFORM_CMS_CATALOGUE_VERSION: catalogue,
  };
  const key = 'b'.repeat(64), poster = 'c'.repeat(64);
  const offer = {sku: '100001', productId: '11111111-1111-4111-8111-111111111111', version: 1, name: 'Create Blender',
    priceMinor: 50000, available: 2, media: [{kind: 'image', key, alt: 'Glass'}, {kind: 'video', key: 'd'.repeat(64), poster},
      {kind: 'image', key: '../other'}],
    sale: {units: 1, priceMinor: 40000, beforeMinor: 50000, percentBp: 2000, payQuantity: null, endsOn: '2027-01-31', introductory: false}};
  const shop = {site: 'the-room', currency: 'DKK', catalogue: [{...offer, sku: 'other', name: 'Other'}, offer],
    payment:'stripe', paymentMode:'live', product: {sku: offer.sku, language:'en', description: 'Small blender.', specifications:'400 ml'}};
  const article = {locale:'en', slug:'juice', title:'Berry smoothie', intro:'Fresh berries', publishedAt:'2026-01-02',
    heroAssetId:'fresh', heroAlt:'Strawberries'};
  const calls = [];
  let answer = () => Response.json(shop);
  const handle = withRoomTextCms(() => assert.fail('Unexpected fallback'), {backendOrigin,
    authy: {validate: async token => token === 'owner' ? {sub: roomOwnerId} : null, active: async () => true},
    fetcher: (url, init) => {
      if (url.href === backendOrigin + '/api/cms/v2/sites') return Response.json({sites: [site]});
      calls.push({url: url.href, ...init});
      if (url.pathname.endsWith('/editorial')) return Response.json({items:[article, {...article, locale:'da',
        title:'Bær', heroAssetId:'not-installed'}, {...article, slug:'mint', publishedAt:'2026-01-01', title:'Mint',
        relatedProductIds:[offer.productId], heroAssetId:key, heroAlt:'Mint blender'}]});
      return answer(url);
    },
  });
  const read = (operation, input, session = 'owner') => handle(new Request(roomCmsOrigin + '/api/cms/room/' + operation, {
    method: 'POST', headers: { Origin: roomCmsOrigin, 'X-Requested-With': 'MRSoftware', 'Content-Type': 'application/json',
      Cookie: '__Host-room-cms=' + session },
    body: JSON.stringify({context, document: 'page-room-home', ...input}),
  }), env);
  const preview = 'room-product-preview', picture = 'room-product-picture';
  assert.equal((await read(preview, {locale: 'da'}, 'another-owner')).status, 401);
  assert.equal((await read(preview, {locale: 'da', context: {...context, installationId: 'another-shop'}})).status, 409);
  assert.equal((await read(preview, {locale: 'da', sku: 'other'})).status, 400);
  assert.equal((await read(preview, {locale: 'xx'})).status, 400);
  assert.equal((await read(picture, {key, source: 'https://other.invalid'})).status, 400);
  assert.equal((await read(picture, {key: '../admin', source: 'media'})).status, 400);
  assert.equal(calls.length, 0);

  const result = await read(preview, {locale: 'en'});
  assert.equal(result.status, 200);
  assert.equal(result.headers.get('cache-control'), 'private, no-store');
  assert.deepEqual(await result.json(), {name: offer.name, priceMinor: 40000, available: 2, description: 'Small blender.',
    canBuy:true, specifications:'400 ml', deliveryNote:'', shopOrigin: roomShopOrigin(), articles:[
      {title:'Mint', intro:'Fresh berries', image:{key, alt:'Mint blender', source:'media'}},
      {title:article.title, intro:article.intro}],
    images: [{key, alt: 'Glass', source: 'media'}, {key: poster, alt: offer.name, source: 'media'}]});
  const api = roomShopOrigin() + '/api/shop/the-room/';
  assert.equal(calls[0].url, api + 'storefront?locale=en&productSku=100001');
  answer = () => Response.json({...shop, product: {sku: 'other', description: 'Unrelated'},
    catalogue: [{...offer, sale: {...offer.sale, units: 2}, imageKey: key, media: []}]});
  assert.deepEqual(await (await read(preview, {locale: 'da'})).json(), {name: offer.name, priceMinor: 50000, available: 2,
    canBuy:true, specifications:'', deliveryNote:'', shopOrigin: roomShopOrigin(), articles:[{title:'Bær', intro:'Fresh berries'}],
    description: '', images: [{key, alt: offer.name, source: 'pictures'}]});
  assert.equal(calls[1].url, api + 'editorial');
  assert.equal(calls[2].url, api + 'storefront?productSku=100001');
  answer = () => Response.json({...shop, catalogue: [shop.catalogue[0]]});
  assert.equal((await read(preview, {locale: 'da'})).status, 503);
  answer = () => Response.json({...shop, extra: 'x'.repeat(1_048_576)});
  assert.equal((await read(preview, {locale: 'da'})).status, 503);
  answer = () => Response.redirect('https://other.invalid');
  assert.equal((await read(preview, {locale: 'da'})).status, 503);
  assert.equal((await read(picture, {key, source: 'media'})).status, 503);
  answer = () => new Response('clip', {headers: {'Content-Type': 'video/mp4'}});
  assert.equal((await read(picture, {key, source: 'media'})).status, 503);
  answer = () => new Response('jpeg', {headers: {'Content-Type': 'image/jpeg', 'Set-Cookie': 'discard'}});
  for (const source of ['media', 'pictures']) {
    const file = await read(picture, {key, source});
    assert.equal(calls.at(-1).url, api + source + '/' + key);
    assert.equal(file.headers.get('set-cookie'), null);
    assert.equal(file.headers.get('content-type'), 'image/jpeg');
    assert.equal(await file.text(), 'jpeg');
  }
  const profile = {version:1, site:'the-room', brand:'Fixture', featuredSku:offer.sku, locales:['da','en'],
    theme:Object.fromEntries(['ink','muted','edge','action','mint','surface'].map(key => [key, '#112233'])),
    presets:{fresh:'example.webp'}, productVideos:[{preset:'fresh', da:'Frisk juice', en:'Fresh juice'}],
    pages:[{id:'home',title:'Forside',sections:['modules']}], defaults:[]};
  const overview = 'room-site-preview', preset = 'room-site-picture', articleRead = 'room-article-preview';
  assert.equal((await read(overview, {}, 'another-owner')).status, 401);
  assert.equal((await read(overview, {site:'another-shop'})).status, 400);
  assert.equal((await read(preset, {preset:'../admin'})).status, 400);
  assert.equal((await read(articleRead, {slug:'elsewhere?x', locale:'en'})).status, 400);
  answer = url => Response.json(url.pathname.endsWith('/cms/site') ? {...profile, site:'elsewhere'} : shop);
  assert.equal((await read(overview, {})).status, 503);
  answer = url => Response.json(url.pathname.endsWith('/cms/site') ?
    {...profile, productVideos:[{...profile.productVideos[0],preset:'not-installed'}]} : shop);
  assert.equal((await read(overview, {})).status, 503);
  assert.equal((await read(preview, {useProfile:true, locale:'en'})).status, 503);
  answer = url => Response.json(url.pathname.endsWith('/cms/site') ? profile : shop);
  const loaded = await read(overview, {});
  assert.equal(loaded.status, 200);
  const publicView = await loaded.json();
  assert.deepEqual(publicView.profile.presets, {fresh:true});
  assert.deepEqual(publicView.profile.productVideos, profile.productVideos);
  assert.equal(publicView.profile.brand, profile.brand);
  assert.deepEqual(publicView.products.da.map(item => item.featured), [false, true]);
  assert.equal(publicView.products.da[1].productId, undefined);
  assert.equal(publicView.newsletter, false);
  assert.equal(publicView.profile.shopOrigin, roomShopOrigin());
  answer = url => Response.json(url.pathname.endsWith('/cms/site') ? {...profile, featuredSku:'other'} : shop);
  const featured = await read(preview, {useProfile:true, locale:'en'});
  assert.equal((await featured.json()).name, 'Other');
  assert.equal(calls.at(-2).url, api + 'storefront?locale=en&productSku=other');
  assert.equal((await read(preview, {useProfile:true, locale:'en', sku:offer.sku})).status, 400);
  answer = url => Response.json(url.pathname.endsWith('/cms/site') ? profile :
    {...shop,product:{sku:offer.sku,description:'Dansk salgstekst',specifications:'400 ml'}});
  const untranslated = await (await read(preview, {useProfile:true, locale:'en'})).json();
  assert.equal(untranslated.description, '');
  assert.equal(untranslated.specifications, '400 ml');
  assert.deepEqual(untranslated.articles[1].image, {preset:'fresh', alt:'Strawberries'});
  assert.deepEqual(publicView.articles.find(card => card.locale === 'en' && card.slug === 'juice').image, untranslated.articles[1].image);
  assert.equal(publicView.articles.find(card => card.locale === 'da').image, undefined);
  assert.equal((await (await read(preview, {useProfile:true, locale:'da'})).json()).articles[0].image, undefined);
  answer = () => Response.json({article:{input:{slug:'juice',locale:'en',body:[{type:'heading2',text:'Mint',url:'/private'}]}}});
  assert.equal((await read(articleRead, {slug:'juice',locale:'da'})).status, 503);
  const item = await read(articleRead, {slug:'juice',locale:'en'});
  assert.deepEqual(await item.json(), {paragraphs:[{heading:true,text:'Mint',items:[]}]});
  assert.equal(calls.at(-1).url, api + 'editorial/articles/juice?locale=en');
  answer = () => new Response('image', {headers:{'Content-Type':'image/webp','Set-Cookie':'discard'}});
  const file = await read(preset, {preset:'fresh'});
  assert.equal(calls.at(-1).url, api + 'cms/images/fresh');
  assert.equal(file.headers.get('set-cookie'), null);
  assert.equal(await file.text(), 'image');
  for (const call of calls) {
    assert.equal(call.method, 'GET');
    assert.equal(call.redirect, 'manual');
    assert.equal(call.credentials, 'omit');
    assert.equal(call.body, undefined);
    assert.deepEqual(Object.keys(call.headers), ['Accept']);
  }
});

test('shop previews fall back to the legacy storefront when the configured origin does not answer', async () => {
  const backendOrigin = 'https://ca-the-room-cms-prod.internal.fixture1.swedencentral.azurecontainerapps.io';
  const target = { applicationId: 'shoppy', organizationId: '1f6cd8b0-dff1-4f38-94b0-073cc61c93eb', installationId: roomInstallationId };
  const context = {...target, catalogueVersion: catalogue};
  const env = {
    BACKOFFICE_HOST: 'cms.hernordic.com', PLATFORM_CMS_ENABLED: 'true', ROOM_CMS_BROWSER: 'true',
    ROOM_CMS_OWNER_OBJECT_ID: roomOwnerId, AUTHY_CLIENT_ID: '07f7a70a-bb65-47a9-9bb1-267d20a82461',
    PLATFORM_CMS_AUTHY_CLIENT_ID: roomCmsClient, PLATFORM_CMS_ORGANIZATION_ID: target.organizationId,
    PLATFORM_CMS_INSTALLATION_ID: roomInstallationId, PLATFORM_CMS_CATALOGUE_VERSION: catalogue,
  };
  const offer = {sku: '100001', productId: '11111111-1111-4111-8111-111111111111', version: 1, name: 'Create Blender',
    priceMinor: 50000, available: 2, media: [], sale: null};
  const shop = {site: 'the-room', currency: 'DKK', catalogue: [offer], payment:'stripe', paymentMode:'live',
    product: {sku: offer.sku, language:'da', description: 'Lille blender.', specifications:''}};
  const seen = [];
  const handle = withRoomTextCms(() => assert.fail('Unexpected fallback'), {backendOrigin,
    authy: {validate: async token => token === 'owner' ? {sub: roomOwnerId} : null, active: async () => true},
    fetcher: (url) => {
      if (url.href === backendOrigin + '/api/cms/v2/sites')
        return Response.json({sites: [{target, catalogueVersion: catalogue, domains: [new URL(roomShopOrigin()).host], permissions: ['read']}]});
      seen.push(url.href);
      if (url.origin === roomShopOrigin()) return new Response('no', { status: 503 });
      if (url.pathname.endsWith('/editorial')) return Response.json({items:[]});
      return Response.json(shop);
    },
  });
  const result = await handle(new Request(roomCmsOrigin + '/api/cms/room/room-product-preview', {
    method: 'POST', headers: { Origin: roomCmsOrigin, 'X-Requested-With': 'MRSoftware', 'Content-Type': 'application/json',
      Cookie: '__Host-room-cms=owner' },
    body: JSON.stringify({context, document: 'page-room-home', locale: 'da'}),
  }), env);
  assert.equal(result.status, 200);
  assert.equal((await result.json()).shopOrigin, roomShopOrigin());
  assert.equal(seen[0].startsWith(roomShopOrigin()), true);
  assert.equal(seen.some(href => href.startsWith(roomShopLegacyOrigin)), true);
});

test('missing shop font licence leaves the Room output path available for a retry', async t => {
  const folder = await mkdtemp(join(tmpdir(), 'room-retry-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const copy = join(folder, 'source'), output = join(folder, 'bundle');
  const licence = 'source-sans-3-OFL.txt';
  await cp(source, copy, { recursive: true });
  await rm(join(copy, licence));
  await assert.rejects(packageRoomCmsBrowser(copy, output), { code: 'ENOENT' });
  await cp(join(source, licence), join(copy, licence));
  await packageRoomCmsBrowser(copy, output);
  assert.deepEqual(await readFile(join(output, licence)), await readFile(join(source, licence)));
});

test('the packaged Room bundle is marked and is not the MR Software editor', async t => {
  const output = await mkdtemp(join(tmpdir(), 'room-bundle-'));
  t.after(() => rm(output, { recursive: true, force: true }));
  await rm(output, { recursive: true, force: true });
  await packageRoomCmsBrowser(source, output);
  const html = await readFile(join(output, 'index.html'), 'utf8');
  const manifest = JSON.parse(await readFile(join(output, 'assets.json'), 'utf8'));
  assert.match(html, /data-room-cms-bundle="text-v1"/);
  assert.doesNotMatch(html, /Redigér webstedet|Udgiv forsiden|\/backoffice\/cms\/platform\//);
  assert.deepEqual(manifest.filter(file => file.startsWith('_astro/')), ['geist-variable.woff2', 'newsreader.woff2', 'room-contract.js', 'room-editor.css',
    'room-editor.js', 'room-modules.js', 'room-product.js', 'room-visual.js', 'section-templates.js', 'shop-frame.js', 'site-preview.js', 'source-sans-3-variable.woff2',
    'the-room-green-blender-jump-poster.webp', 'the-room-mango-pudding-poster.webp', 'the-room-tour-base.webp',
    'the-room-tour-cup.webp', 'the-room-tour-ring.webp'].map(file => '_astro/' + file));
  // The shop's own page comes along as Shoppy built it, and asks only for files that are here.
  const preview = await readFile(join(output, 'preview.html'), 'utf8');
  assert.match(preview, /data-room-preview="v1"/);
  for (const [, file] of preview.matchAll(/(?:src|href)="\/cms\/assets\/([^"]+)"/g)) assert.ok(manifest.includes(file), file);
  assert.deepEqual(manifest.filter(file => !file.startsWith('_astro/')),
    JSON.parse(await readFile(join(roomPreviewSource, 'assets.json'), 'utf8')).map(file => 'preview/' + file));
  // Pinned from TBD-APS/boney@4add4cf2231342dcc37d954661eb76d31dd27d64 contracts/cms/v2/sections/v1/templates.js.
  assert.equal(createHash('sha256').update(await readFile(join(output, '_astro/section-templates.js'))).digest('hex'),
    '1dd12a56f0d882f716653be4a73c13e31c450059c51bd186b8f4ca69cfa12887');
  const cold = await createAzurePlatformCmsOrigin(output, {});
  cold.listen(0, '127.0.0.1');
  await once(cold, 'listening');
  t.after(() => cold.close());
  const coldRoot = 'http://127.0.0.1:' + cold.address().port;
  assert.equal((await fetch(coldRoot + '/health')).status, 200);
  assert.equal((await fetch(coldRoot + '/cms/')).status, 404);
  await assert.rejects(createAzurePlatformCmsOrigin(output, { PLATFORM_CMS_ENABLED: 'true' }), /requires the Room editor/);
  const script = await readFile(join(output, '_astro/room-editor.js'), 'utf8');
  assert.match(script, /\/api\/cms\/room\//);
  assert.match(script, /call\('draft'/);
  assert.match(script, /call\('publish-room'/);
  assert.match(script, /call\('rollback-room'/);
  assert.match(script, /roomCmsRequest\('translate'/);
  assert.match(script, /timeoutCode: 'translation_timeout'/);
  assert.match(script, /roomPreviewCopy/);
  assert.match(script, /Gemt\. Den udgivne tekst er uændret\./);
  assert.match(script, /Udgivet\. Butikken kan hente teksten\./);
  assert.match(script, /Udgivelsen er fortrudt\. Kladden på skærmen er uændret\./);
  assert.doesNotMatch(script, /publish-preview|Udgiv forsiden|Den offentlige side er uændret/);
  assert.doesNotMatch(script, /\/api\/cms\/platform\//);

  const plain = await mkdtemp(join(tmpdir(), 'room-plain-'));
  t.after(() => rm(plain, { recursive: true, force: true }));
  await writeFile(join(plain, 'index.html'), '<h1>MR Software</h1>');
  const rejected = join(plain, 'out');
  await assert.rejects(packageRoomCmsBrowser(plain, rejected), /requires its own bundle/);

  const roomBackend = 'https://ca-the-room-cms-prod.internal.fixture1.swedencentral.azurecontainerapps.io';
  const server = await createAzurePlatformCmsOrigin(output, {
    PLATFORM_CMS_ENABLED: 'true',
    PLATFORM_CMS_AUTHY_CLIENT_ID: roomCmsClient,
    PLATFORM_CMS_ORGANIZATION_ID: '1f6cd8b0-dff1-4f38-94b0-073cc61c93eb',
    PLATFORM_CMS_INSTALLATION_ID: roomInstallationId,
    PLATFORM_CMS_CATALOGUE_VERSION: catalogue,
    AUTHY_CLIENT_ID: '07f7a70a-bb65-47a9-9bb1-267d20a82461',
    ROOM_CMS_BROWSER: 'true',
    ROOM_CMS_OWNER_OBJECT_ID: roomOwnerId,
    PLATFORM_CMS_PRIVATE_BACKEND: roomBackend,
    ROOM_CMS_PRIVATE_BACKEND_SHA256: createHash('sha256').update(roomBackend).digest('hex'),
  }, {
    authy: {
      server: 'https://authy.mrsoftware.dk',
      active: async () => true,
      validate: async (token, config) => token === 'room-token' && config.clientId === roomCmsClient ? { sub: roomOwnerId } : null,
    },
    fetcher: (url, init) => {
      assert.equal(String(url), roomBackend + '/api/cms/room-modules-published');
      assert.deepEqual(init.headers, {Accept:'application/json'});
      const copy = {menuProducts:'Shop', menuUniverse:'Ideas', footerProducts:'Blenders', footerArticles:'Recipes', footerContact:'Contact'};
      return Response.json({...contract, schemaVersion:'room-modules-v4', labels:{da:copy, en:copy}});
    },
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const send = (path, accept = 'application/json') => new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port: server.address().port, path,
      headers: { Host: 'cms.hernordic.com', Cookie: '__Host-room-cms=room-token', Accept: accept } }, response => {
      let data = '';
      response.setEncoding('utf8');
      response.on('data', chunk => { data += chunk; });
      response.on('end', () => resolve({ status: response.statusCode, type: response.headers['content-type'], data }));
    });
    req.on('error', reject);
    req.end();
  });
  const page = await send('/cms/');
  assert.equal(page.status, 200);
  assert.match(page.data, /data-room-cms-bundle="text-v1"/);
  assert.match(page.data, /Gem kladden/);
  assert.match(page.data, /id="cms-publish"[^>]*hidden>Udgiv</);
  assert.match(page.data, /id="cms-translate"[^>]*hidden>Oversæt til engelsk</);
  assert.match(page.data, /Fortryd udgivelsen/);
  assert.match(page.data, /Forhåndsvisning på dansk/);
  assert.match(page.data, /Forhåndsvisning på engelsk/);
  assert.match(page.data, /aria-disabled="true"/);
  assert.doesNotMatch(page.data, /<a[^>]+class="cta"/);
  const asset = await send('/cms/assets/_astro/room-editor.js');
  assert.equal(asset.status, 200);
  assert.match(asset.type, /javascript/);
  const projection = '/api/cms/room-modules-published';
  assert.deepEqual(JSON.parse((await send(projection)).data), contract);
  const current = JSON.parse((await send(projection, 'application/vnd.shoppy.room-modules.v4+json, application/json')).data);
  assert.equal(current.labels.en.footerArticles, 'Recipes');
  assert.equal(current.schemaVersion, 'room-modules-v4');
});

test('a shop preview that is incomplete, changed by hand or of another version is not packaged', async t => {
  const temp = await mkdtemp(join(tmpdir(), 'room-preview-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const page = '<html data-room-preview="v1"><script type="module" src="/cms/assets/preview/index-1.js"></script></html>';
  let count = 0;
  const preview = async files => {
    const directory = join(temp, 'preview' + ++count);
    await mkdir(directory);
    for (const [name, body] of Object.entries(files)) await writeFile(join(directory, name), body);
    return directory;
  };
  const good = { 'index.html': page, 'assets.json': '["index-1.js"]', 'index-1.js': 'export {};' };
  for (const [change, reason] of [
    [{ 'index.html': page.replace('v1', 'v2') }, /another version/],
    [{ 'assets.json': '["index-1.js","index-2.js"]' }, /not complete/],
    [{ 'extra.js': '' }, /not complete/],
    [{ 'assets.json': '["../index-1.js"]' }, /Unexpected file/],
    [{ 'index.html': page.replace('/cms/assets/preview/', 'https://hernordic.com/') }, /does not bring/],
  ]) await assert.rejects(readRoomPreview(await preview({ ...good, ...change })), reason);

  const target = join(temp, 'vendored');
  const source = await preview(good), revision = 'a'.repeat(40);
  await assert.rejects(vendorRoomPreview(source, 'main', target), /full Shoppy revision/);
  assert.deepEqual(await vendorRoomPreview(source, revision, target), ['index-1.js']);
  assert.match(await readFile(join(target, 'SOURCE.md'), 'utf8'), new RegExp(revision));
  assert.equal((await readRoomPreview(target, ['SOURCE.md'])).page, page);
  // A copy that cannot be read leaves the one that is there.
  await assert.rejects(vendorRoomPreview(await preview({ ...good, 'extra.js': '' }), revision, target), /not complete/);
  assert.equal((await readRoomPreview(target, ['SOURCE.md'])).page, page);
});

test('the copy of the shop preview is the one its record names', async () => {
  const { page, files } = await readRoomPreview(roomPreviewSource, ['SOURCE.md']);
  const sum = createHash('sha256').update(page);
  for (const name of [...files.keys()].sort()) sum.update(name).update(files.get(name));
  assert.ok((await readFile(join(roomPreviewSource, 'SOURCE.md'), 'utf8')).includes(sum.digest('hex')));
});

test('the Room image build stays separate from the MR Software editor image', async () => {
  const room = await readFile(new URL('../Dockerfile.azure-platform-cms-room', import.meta.url), 'utf8');
  const website = await readFile(new URL('../Dockerfile.azure-platform-cms', import.meta.url), 'utf8');
  assert.match(room, /package-azure-platform-cms-room\.mjs cms\/room-browser/);
  assert.match(room, /COPY vendor\/shoppy\/room-preview-v1 vendor\/shoppy\/room-preview-v1\n/);
  assert.doesNotMatch(room, /ROOM_CMS_BROWSER|MR_CMS_BROWSER_PUBLISH|MR_CMS_PUBLIC_HOME_RELAY|cms-browser-tunnel|build:commercial/);
  assert.match(website, /package-azure-platform-cms\.mjs/);
  // Both images run the same origin, which needs the module rules. The website image takes nothing else of the Room editor.
  const rules = 'COPY cms/room-browser/room-contract.js cms/room-browser/\n';
  assert.ok(room.includes(rules) && website.includes(rules));
  assert.doesNotMatch(website.replace(rules, ''), /package-azure-platform-cms-room|cms\/room-browser/);
  const workflow = await readFile(new URL('../.github/workflows/cms-room-browser-azure.yml', import.meta.url), 'utf8');
  assert.match(workflow, /Dockerfile\.azure-platform-cms-room/);
  assert.match(workflow, /the-room-cms-browser-\$\{\{ github\.sha \}\}/);
  assert.doesNotMatch(workflow, /platform-cms-browser-\$\{\{ github\.sha \}\}/);
  // Publishing takes only the newest main commit, so every merge to main builds an image. A pull request keeps its paths.
  assert.match(workflow, /\n  push:\n    branches: \[main\]\n\npermissions:/);
  assert.match(workflow, /\n  pull_request:\n    paths:\n/);
  // The owner publishes the checked Room artifact by hand; nothing publishes it on a push.
  const publish = await readFile(new URL('../.github/workflows/cms-room-browser-publish.yml', import.meta.url), 'utf8');
  assert.doesNotMatch(publish, /workflow_run|pull_request|push:/);
  assert.match(publish, /cms-room-browser-azure\.yml/);
  assert.match(publish, /admit_artifact\.sh "\$revision" the-room-cms-browser/);
  assert.match(publish, /room-git-\$GITHUB_SHA-a\$ARTIFACT_ID/);
  assert.doesNotMatch(publish, /proxy|containerapp|terraform/);
});

test('the Room projection requires bounded bilingual lists and shop-owned CTA destinations', () => {
  const item = { heading: 'Blend', text: 'Start here' };
  const list = { items:[item] };
  const action = { heading:'Mint', label:'Read more' };
  const id = '11111111-1111-4111-8111-111111111111';
  const steps = { id, kind:'steps', da:list, en:list };
  const benefits = { ...steps, id:'22222222-2222-4222-8222-222222222222', kind:'benefits' };
  const cta = { id:'33333333-3333-4333-8333-333333333333', kind:'cta', da:action, en:action };
  const value = {schemaVersion:'room-modules-v1', installationId:roomInstallationId, document:'page-room-home',
    revision:id, blocks:[steps,benefits,cta]};
  assert.deepEqual(projectRoomModules(value), value);
  for (const bad of [
    {...steps, en:{items:[]}}, {...benefits, da:{items:[item,item]}},
    {...benefits, en:{items:[{...item,text:'x'.repeat(281)}]}},
    {...steps, da:{items:[{...item,price:'1 kr'}]}},
    {...cta, da:{...action,path:'/checkout'}}, {...cta, en:{...action,label:'<a>'}},
  ]) assert.equal(projectRoomModules({...value,blocks:[bad]}),null);
});

const contract = JSON.parse(await readFile(new URL('./fixtures/room-modules-v3.json', import.meta.url), 'utf8'));
const roomBackendOrigin = 'https://ca-the-room-cms-prod.internal.fixture1.swedencentral.azurecontainerapps.io';

test('the relay passes the five shop sections on and refuses anything the contract does not name', () => {
  assert.deepEqual(projectRoomModules(contract), contract);
  const [announcement, hero, trust, comparison, included] = contract.blocks;
  const withBlock = (...blocks) => projectRoomModules({ ...contract, blocks });
  for (const bad of [
    { ...announcement, page: 'home' }, { ...announcement, endsAt: '2099-12-24T22:59:59+01:00' },
    { ...announcement, action: { ...announcement.action, target: 'https://evil.example' } },
    { ...hero, images: [] }, { ...hero, videoAssetId: 'https://evil.example/clip.mp4' }, { ...hero, page: 'checkout' },
    { ...trust, items: trust.items.slice(1) }, { ...trust, items: [{ ...trust.items[0], icon: 'star' }, trust.items[1]] },
    { ...comparison, rows: comparison.rows.slice(1) }, { ...comparison, price: '1 kr.' },
    { ...included, items: [{ ...included.items[0], image: undefined }, included.items[1]] },
    { ...included, da: { ...included.da, heading: '' } }, { ...included, kind: 'constructor' },
  ]) assert.equal(withBlock(bad), null, JSON.stringify(bad).slice(0, 80));
  assert.equal(withBlock(announcement, { ...announcement, id: hero.id }), null);
  // A reader that only knows an older version must never be sent a newer section under the old name.
  for (const schemaVersion of ['room-modules-v1', 'room-modules-v2', 'room-modules-v4'])
    assert.equal(projectRoomModules({ ...contract, schemaVersion }), null);
  const story = { id: hero.id, kind: 'story', da: { heading: 'A', body: 'B' }, en: { heading: 'A', body: 'B' } };
  assert.equal(projectRoomModules({ ...contract, schemaVersion: 'room-modules-v2', blocks: [{ ...story, page: 'product' }] }), null);
  assert.ok(withBlock({ ...story, page: 'product' }));
  const many = count => Array.from({ length: count }, (_, index) => ({ ...story, id: story.id.slice(0, -2) + String(index + 10) }));
  assert.ok(withBlock(...many(16)));
  assert.equal(withBlock(...many(17)), null);
});

test('a full layout of Danish letters, six bytes each in the CMS answer, still reaches the shop', async () => {
  const text = 'æ'.repeat(500);
  const blocks = Array.from({ length: 16 }, (_, index) => ({ ...contract.blocks[2], id: '33333333-3333-4333-8333-3333333333' + (index + 10),
    da: { heading: 'æ'.repeat(100), body: text }, en: { heading: 'æ'.repeat(100), body: text },
    items: Array.from({ length: 4 }, () => ({ icon: 'support', da: { heading: 'æ'.repeat(100), body: 'æ'.repeat(160) }, en: { heading: 'æ'.repeat(100), body: 'æ'.repeat(160) } })) }));
  const escaped = JSON.stringify({ ...contract, blocks }).replaceAll('æ', '\\u00E6');
  assert.ok(escaped.length > 256 * 1024);
  const response = await readRoomModulesPublished(async () => new Response(escaped, { headers: { 'content-type': 'application/json' } }), roomBackendOrigin);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).blocks.length, 16);
});

test('the media relay forwards a safe Range and nothing about the visitor, and only returns approved types', async () => {
  const [{ images: [{ assetId }] }] = contract.blocks.slice(1);
  const calls = [];
  let next;
  const read = (id, range) => readRoomMedia(async (url, init) => { calls.push({ url: String(url), init }); return next(); }, roomBackendOrigin, id, range);
  next = () => new Response('part', { status: 206, headers: { 'content-type': 'video/mp4', 'content-range': 'bytes 0-3/9', 'accept-ranges': 'bytes', 'set-cookie': 'a=b' } });
  const part = await read(assetId, 'bytes=0-3');
  assert.deepEqual([part.status, part.headers.get('content-range'), part.headers.get('accept-ranges'), part.headers.get('content-length'), part.headers.get('set-cookie')],
    [206, 'bytes 0-3/9', 'bytes', '4', null]);
  assert.equal(calls[0].url, roomBackendOrigin + '/cms-media/' + assetId);
  assert.equal(calls[0].init.headers.Range, 'bytes=0-3');
  assert.equal(calls[0].init.credentials, 'omit');
  assert.equal(Object.hasOwn(calls[0].init.headers, 'Authorization'), false);
  await read(assetId, 'bytes=0-3,5-6');
  assert.equal(Object.hasOwn(calls[1].init.headers, 'Range'), false);
  next = () => new Response(null, { status: 416, headers: { 'content-range': 'bytes */9' } });
  assert.deepEqual([(await read(assetId, 'bytes=99-')).status, (await read(assetId, 'bytes=99-')).headers.get('content-range')], [416, 'bytes */9']);
  next = () => new Response('<script>', { headers: { 'content-type': 'text/html' } });
  assert.equal((await read(assetId)).status, 503);
  next = () => new Response(new Uint8Array(4 * 1024 * 1024 + 1), { headers: { 'content-type': 'image/png' } });
  assert.equal((await read(assetId)).status, 503);
  next = () => new Response(null, { status: 404 });
  assert.equal((await read(assetId)).status, 404);
  const before = calls.length;
  for (const id of ['', 'ast_1', '../api/cms/v2/read', assetId + '/x']) assert.equal((await read(id)).status, 404);
  assert.equal(calls.length, before);
});

test('an unchanged draft reads the same however the CMS wrote it', async () => {
  const { canonical, countdown } = await import('../cms/room-browser/room-modules.js');
  const [announcement, hero] = contract.blocks;
  const reordered = Object.fromEntries(Object.entries(hero).reverse());
  assert.equal(JSON.stringify(canonical([{ ...reordered, page: 'home' }])), JSON.stringify(canonical([hero])));
  assert.equal(canonical([announcement])[0].endsAt, '2099-12-24T22:59:59.000Z');
  assert.deepEqual([countdown(90_061_000, 'da'), countdown(3_600_000, 'en'), countdown(61_000, 'da')], ['1 dag 1 t.', '1 hr 0 min.', '1 min. 1 sek.']);
});

test('the v4 relay requires a complete bilingual set of link labels and the original section contract', async () => {
  const da = {menuProducts:'Varer', menuUniverse:'Idéer', footerProducts:'Blendere', footerArticles:'Læs mere', footerContact:'Kontakt os'};
  const en = {menuProducts:'Shop', menuUniverse:'Ideas', footerProducts:'Blenders', footerArticles:'Read more', footerContact:'Contact us'};
  const labels = {da, en};
  const layout = {...contract, schemaVersion:'room-modules-v4', labels};
  assert.deepEqual(projectRoomModules(layout), layout);
  const read = (accept, body = layout) => readRoomModulesPublished(async () => Response.json(body), roomBackendOrigin, undefined, accept);
  const media = 'application/vnd.shoppy.room-modules.v4+json';
  for (const accept of [undefined, 'application/json', '*/*', media + ';q=0', media + '; q=0.000',
    media + ';q=1.1', media + ';q=bad', media + ';q=0;q=1']) {
    const legacy = await read(accept);
    assert.deepEqual(await legacy.json(), contract);
    assert.match(legacy.headers.get('vary'), /Accept/);
  }
  for (const accept of [media + ', application/json', media + ';q=1', media.toUpperCase() + '; Q=1.00',
    'application/json, ' + media + '; q=0.75'])
    assert.deepEqual(await (await read(accept)).json(), layout, accept);
  // A URL-like caption is still plain text. A destination field is never accepted.
  const text = {...layout, labels:{da:{...da, menuUniverse:'example.dk'}, en}};
  assert.deepEqual(projectRoomModules(text), text);
  assert.equal((await read('application/json', {...layout, labels:{da}})).status, 404);
  for (const bad of [{...contract, labels}, {...layout, draft:{}}, {...layout, blocks:[{...contract.blocks[0], price:1}]},
    ...[null, {da}, {...labels, nb:en}, {da, en:{...en, href:'/checkout'}}, {da:{...da, terms:'Hidden'}, en},
      ...['', ' ', ' padded', '\u200b', 'X\u202e', 'X\nY', '<b>', 'X'.repeat(33)].map(menuProducts => ({da:{...da, menuProducts}, en}))]
      .map(labels => ({...layout, labels}))])
    assert.equal(projectRoomModules(bad), null);
});

test('v5 slot changes stay on their page, legacy shops keep compatible blocks and labels', async () => {
  const {validSiteBlocks,validSiteProfile} = await import('../cms/room-browser/room-contract.js');
  const {canonical} = await import('../cms/room-browser/room-modules.js');
  const {templateState} = await import('../cms/room-browser/site-preview.js');
  const v5 = JSON.parse(await readFile(new URL('./fixtures/room-modules-v5.json', import.meta.url), 'utf8'));
  const [article, grid, scene] = v5.blocks;
  const theme = {ink:'#123456', muted:'#111111',edge:'#999999',action:'#224466',mint:'#eeffee',surface:'#ffffff'};
  const profile = {version:1, site:'example', brand:'Example', featuredSku:'ABC', locales:['da','en'],theme,
    presets:{fresh:'example.webp'}, pages:['home','article','tour'].map(id=>({id,title:id,sections:['modules']})),
    defaults:[{...grid,items:article.items.slice(0,1)},scene]};
  assert.equal(validSiteProfile(profile,'example'),true);
  assert.equal(validSiteProfile({...profile,productVideos:[]},'example'),true);
  const clip = {preset:'fresh', da:'Frisk juice', en:'Fresh juice'};
  for (const productVideos of [null, [null], [{...clip, preset:'missing'}], [{...clip, en:''}],
    [{...clip, da:'<script>'}], [{...clip, href:'/untrusted'}], Array(13).fill(clip)])
    assert.equal(validSiteProfile({...profile,productVideos},'example'),false);
  assert.equal(validSiteProfile(profile,'wrong'),false);
  assert.equal(validSiteProfile({...profile,theme:{...theme,ink:'url(test)'}},'example'),false);
  assert.equal(validSiteProfile({...profile,pages:[{id:'home',title:'x',sections:['script','modules']}]},'example'),false);
  assert.equal(validSiteBlocks(profile, v5.blocks),true);
  assert.equal(validSiteBlocks(profile, [{...scene,slot:'missing'}]),false);
  const stale = structuredClone(article);
  stale.items[0].image.preset = 'missing';
  assert.equal(validSiteBlocks(profile,[stale]),false);
  const template = templateState(profile, [article, grid], canonical);
  assert.deepEqual(template.saved(), [article, grid]);
  assert.equal(template.blocks.length,3);
  assert.deepEqual(projectRoomModules(v5),v5);
  for (const block of [{...article,page:'checkout'},{...scene,slot:'../admin'},{...article,slot:'bad name'},
    {...grid,items:[{...article.items[0],image:{preset:'../admin',alt:{da:'a',en:'b'}}}]},
    {...grid,items:[{...article.items[0],image:{...article.items[0].image,assetId:article.items[1].image.assetId}}]}])
    assert.equal(projectRoomModules({...v5,blocks:[block]}),null);
  assert.equal(projectRoomModules({...v5,blocks:[grid,{...grid,id:article.id}]}),null);
  assert.equal(projectRoomModules({...v5,schemaVersion:'room-modules-v4'}),null);
  const withLegacy = {...v5,blocks:[...v5.blocks, contract.blocks.at(-1)]};
  const media = n => 'application/vnd.shoppy.room-modules.v'+n+'+json';
  const read = async accept => (await readRoomModulesPublished(async()=>Response.json(withLegacy),roomBackendOrigin,undefined,accept)).json();
  assert.deepEqual(await read(media(5)+', '+media(4)+', application/json'),withLegacy);
  assert.deepEqual(await read(media(5)+';q=0, '+media(4)), {...withLegacy,schemaVersion:'room-modules-v4',blocks:[contract.blocks.at(-1)]});
  assert.deepEqual(await read('application/json'), {...contract,blocks:[contract.blocks.at(-1)]});
});
