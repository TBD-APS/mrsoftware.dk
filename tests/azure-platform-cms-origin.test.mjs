import { createHash } from 'node:crypto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { once } from 'node:events';
import { buildAzureHomeCatalogue } from '../tools/platform-azure-home-catalogue.mjs';
import { packageAzurePlatformCms } from '../tools/package-azure-platform-cms.mjs';
import { createAzurePlatformCmsOrigin } from '../tools/azure-platform-cms-origin.mjs';
import { roomCmsClient, roomInstallationId, roomOwnerId, roomShopLegacyOrigin, roomShopOrigin } from '../cms/platform-cms.mjs';
import { catalogueVersion, context, fakeAuthy, fixtureOwner, field, platformFixture, settings, target, otherInstallation } from './helpers/platform-cms-fixture.mjs';

const origin = 'https://cms.mrsoftware.dk';
const privateBackend = 'https://ca-platform-cms-prod.fixture1.swedencentral.azurecontainerapps.io';
const azureSettings = { ...settings, PLATFORM_CMS_PRIVATE_BACKEND: privateBackend };
const page = '/backoffice/cms/platform/';
const cookie = '__Host-mr-platform-cms=cms-fixture-token';

async function fixture(t, env = azureSettings, authy = fakeAuthy, fetcher, fingerprint = createHash('sha256').update(privateBackend).digest('hex'), layoutPreview = false) {
  const temp = await mkdtemp(join(tmpdir(), 'cms-origin-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const files = {
    'backoffice/cms/platform/index.html': '<link rel="stylesheet" href="/_astro/editor.css"><script type="module" src="/_astro/editor.js"></script><h1>Privat CMS</h1>' + (layoutPreview ? '<div data-layout-preview="unpackaged" data-media-preview="unpackaged"></div>' : ''),
    '_astro/editor.js': 'import "./shared.js";',
    '_astro/shared.js': 'export const present = true;',
    '_astro/editor.css': '@font-face{src:url(/assets/fonts/geist.woff2)}',
    'assets/fonts/geist.woff2': Buffer.from([1, 5]),
    '_astro/unrelated.js': 'throw Error("Not part of Platform CMS");',
  };
  const src = join(temp, 'src'), bundle = join(temp, 'bundle');
  for (const [file, body] of Object.entries(files)) {
    await mkdir(join(src, file, '..'), { recursive: true });
    await writeFile(join(src, file), body);
  }
  await packageAzurePlatformCms(src, bundle);
  const api = platformFixture();
  const server = await createAzurePlatformCmsOrigin(bundle, env, { authy, ownerSubject: fixtureOwner, fetcher: fetcher ?? api.fetcher, backendFingerprint: fingerprint });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  function send(path, { method = 'GET', headers = {}, body } = {}) {
    return new Promise((resolve, reject) => {
      const req = request({ host: '127.0.0.1', port: server.address().port, path, method,
        headers: { Host: new URL(origin).host, ...headers } }, res => {
        let data = '';
        res.setEncoding('utf8');
        res.on('data', chunk => { data += chunk; });
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, rawHeaders: res.rawHeaders, data }));
      });
      req.on('error', reject);
      req.end(body === undefined ? undefined : JSON.stringify(body));
    });
  }
  return { send, api, bundle };
}

test('the origin packages only CMS dependencies and serves no other page or other host', async t => {
  const { send, api, bundle } = await fixture(t);
  const manifest = JSON.parse(await readFile(join(bundle, 'assets.json'), 'utf8'));
  assert.deepEqual(manifest, ['_astro/editor.css', '_astro/editor.js', '_astro/shared.js', 'assets/fonts/geist.woff2']);
  const anonymous = await send(page, { headers: { Accept: 'text/html' } });
  assert.equal(anonymous.status, 303);
  assert.match(anonymous.headers.location, /^\/auth\/platform-cms\/sign-in\?/);
  assert.equal(await send(page, { headers: { Host: 'mrsoftware.dk', 'X-Forwarded-Host': 'cms.mrsoftware.dk', Cookie: cookie } }).then(r => r.status), 404);
  for (const alias of ['/', '/backoffice/cms/live/']) {
    const redirect = await send(alias);
    assert.equal(redirect.status, 303);
    assert.equal(redirect.headers.location, page);
  }
  assert.equal(await send(page + 'assets/_astro/unrelated.js').then(r => r.status), 404);
  assert.equal(await send(page + 'assets/_astro/editor.js').then(r => r.status), 200);
  assert.match((await send(page + 'assets/_astro/editor.css')).data, /platform\/assets\/assets\/fonts\/geist\.woff2/);
  const pageResult = await send(page, { headers: { Cookie: cookie } });
  assert.equal(pageResult.status, 200);
  assert.match(pageResult.data, /platform\/assets\/_astro\/editor\.js/);
  assert.match(pageResult.headers['cache-control'], /no-store/);
  assert.equal((await send('/api/cms/room-published')).status, 404);
  assert.equal(api.calls.length, 0);
});

test('the origin accepts the packaged Shippy preview map style but no unrelated stylesheet', async t => {
  const { send, bundle, api } = await fixture(t, undefined, undefined, undefined, undefined, true);
  const manifestPath = join(bundle, 'assets.json');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  const style = 'homepage-preview/css/mappy-order.css';
  assert.ok(manifest.includes(style));
  for (const [asset, type] of [
    ['homepage-preview/css/homepage.css', 'text/css; charset=utf-8'],
    ['homepage-preview/assets/hero/editorial/workslip-wide.6c8cadfa56e8.webp', 'image/webp'],
  ]) {
    assert.ok(manifest.includes(asset), asset);
    const response = await send(page + 'assets/' + asset);
    assert.equal(response.status, 200);
    assert.equal(response.headers['content-type'], type);
    assert.equal(response.headers['cache-control'], 'private, no-store');
  }
  const editor = await send(page, { headers: { Cookie: cookie } });
  assert.equal(editor.status, 200);
  assert.match(editor.data, /data-page-shippy=/);
  const response = await send(page + 'assets/' + style);
  assert.equal(response.status, 200);
  assert.match(response.headers['content-type'], /^text\/css/);
  assert.equal(response.headers['cache-control'], 'private, no-store');
  assert.match(response.data, /\.mappy-order/);
  assert.equal((await send(page + 'assets/' + style, { headers: { Host: 'mrsoftware.dk' } })).status, 404);
  assert.equal(api.calls.length, 0);
  await writeFile(manifestPath, JSON.stringify([...manifest, 'homepage-preview/css/unrelated.css']));
  await assert.rejects(createAzurePlatformCmsOrigin(bundle, {}), /Invalid Platform CMS bundle/);
});

test('protected responses send one authoritative value for each privacy header', async t => {
  const { send } = await fixture(t);
  const responses = [
    await send(page, { headers: { Cookie: cookie } }),
    await send(page, { method: 'HEAD', headers: { Cookie: cookie } }),
    await send(page, { headers: { Accept: 'text/html' } }),
    await send('/api/cms/platform/open', { method: 'POST', headers: {
      Origin: origin, 'X-Requested-With': 'MRSoftware', 'Content-Type': 'application/json',
    }, body: {} }),
  ];
  assert.deepEqual(responses.map(r => r.status), [200, 200, 303, 401]);
  assert.equal(responses[1].data, '');
  for (const result of responses) {
    for (const [name, value] of Object.entries({
      'cache-control': 'private, no-store', 'referrer-policy': 'no-referrer',
      'x-frame-options': 'DENY', 'x-robots-tag': 'noindex, nofollow, noarchive',
    })) {
      assert.equal(result.headers[name], value, name);
      assert.equal(result.rawHeaders.filter((header, i) => i % 2 === 0 && header.toLowerCase() === name).length, 1, name);
    }
  }
});

test('the published-only machine relay is not indexed or cached by public intermediaries', async t => {
  const seed = JSON.parse(await readFile(new URL('../tools/azure-homepage-content.json', import.meta.url), 'utf8'));
  const specs = buildAzureHomeCatalogue(seed).documents['home-page'].fields;
  const revision = '12345678-4321-4678-8765-123456789012';
  const fields = Object.fromEntries(['da', 'en'].map(locale => [locale,
    Object.fromEntries(specs.map(spec => [spec.id, spec.defaults[locale]]))]));
  const {send} = await fixture(t, {...azureSettings, MR_CMS_PUBLIC_HOME_RELAY: 'true'}, fakeAuthy, async url => {
    assert.equal(url.href, privateBackend + '/api/cms/public-home');
    return Response.json({revision, catalogueVersion, fields});
  });
  const result = await send('/api/website/published-home');
  assert.equal(result.status, 200);
  assert.equal(JSON.parse(result.data).revision, revision);
  assert.equal(result.headers['cache-control'], 'private, no-store');
  assert.equal(result.headers['x-robots-tag'], 'noindex, nofollow, noarchive');
});

test('a prototype-based Authy adapter preserves the callback and its three separate cookies', async t => {
  const calls = [];
  class PrototypeAuthy {
    #adapter = fakeAuthy;
    get server() { return this.#adapter.server; }
    validate(...args) { return this.#adapter.validate(...args); }
    active(...args) { return this.#adapter.active(...args); }
    redeem(grant) {
      assert.equal(this.#adapter, fakeAuthy);
      calls.push(grant);
      return Response.json({ token_type: 'Bearer', access_token: 'cms-fixture-token',
        refresh_token: 'r'.repeat(43), expires_in: 300 });
    }
  }
  const { send } = await fixture(t, azureSettings, new PrototypeAuthy());
  const authRoute = '/auth/platform-cms';
  const start = await send(authRoute + '/sign-in');
  assert.equal(start.status, 303);
  const authorization = new URL(start.headers.location);
  const callback = await send(authRoute + '/callback?' + new URLSearchParams({
    code: 'cms-fixture-authorization-code', state: authorization.searchParams.get('state'),
  }), { headers: { Cookie: start.headers['set-cookie'][0].split(';')[0] } });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].redirect_uri, origin + authRoute + '/callback');
  assert.equal(callback.status, 303);
  assert.deepEqual(callback.headers['set-cookie'].map(value => value.split('=')[0]), [
    '__Host-mr-platform-cms-login', '__Host-mr-platform-cms', '__Host-mr-platform-cms-refresh',
  ]);
  assert.match(callback.headers['set-cookie'][0], /Max-Age=0/i);
  assert.equal(callback.rawHeaders.filter((header, i) => i % 2 === 0 && header.toLowerCase() === 'set-cookie').length, 3);
});

test('the existing Authy boundary allows a bilingual private draft and refuses sibling installs and publication', async t => {
  const { send, api } = await fixture(t);
  const headers = { Cookie: cookie, Origin: origin, 'X-Requested-With': 'MRSoftware', 'Content-Type': 'application/json' };
  const call = (path, body, overrides = {}) => send('/api/cms/platform/' + path,
    { method: 'POST', headers: { ...headers, ...overrides }, body });
  assert.equal((await call('open', {}, { Cookie: '' })).status, 401);
  assert.equal((await call('open', {}, { Origin: 'https://other.example' })).status, 403);
  const draft = { catalogueVersion, da: { fields: { [field]: { text: 'Dansk kladde' } } },
    en: { fields: { [field]: { text: 'English draft' } } } };
  const saved = await call('draft', { context, expectedVersion: null, idempotencyKey: 'fixture-cms-v2', content: draft });
  assert.equal(saved.status, 200);
  assert.equal(JSON.parse(saved.data).publishedRevision, null);
  const open = await call('open', {});
  assert.deepEqual(JSON.parse(open.data).record.draft.content, draft);
  assert.equal((await call('publish', { context })).status, 404);
  api.switch({ ...target, installationId: otherInstallation });
  assert.equal((await call('open', {})).status, 403);
  assert.ok(api.calls.every(entry => entry.redirect === 'manual' && entry.url.startsWith(privateBackend + '/api/cms/v2/')));
});

test('the disabled Azure origin serves neither the editor nor its assets', async t => {
  const { send, api } = await fixture(t, {});
  assert.equal((await send(page, { headers: { Cookie: cookie } })).status, 404);
  assert.equal((await send(page + 'assets/_astro/editor.js')).status, 404);
  assert.equal(api.calls.length, 0);
});

test('enabling the editor cannot forward data through the public gateway or a different origin', async t => {
  await assert.rejects(() => fixture(t, { ...azureSettings, PLATFORM_CMS_PRIVATE_BACKEND: 'https://api.mrsoftware.dk' }),
    /exact private CMS origin/);
  const internalWebsite = 'https://ca-platform-cms-prod.internal.fixture1.swedencentral.azurecontainerapps.io';
  await assert.rejects(() => fixture(t, { ...azureSettings, PLATFORM_CMS_PRIVATE_BACKEND: internalWebsite }, fakeAuthy, undefined,
    createHash('sha256').update(internalWebsite).digest('hex')), /exact private CMS origin/);
});

test('the corporate browser accepts only the pinned rebuilt internal CMS, with the Authy gate intact', async t => {
  const { bundle } = await fixture(t);
  const backend = 'https://ca-platform-cms-prod.internal.livelyground-7b7407c4.swedencentral.azurecontainerapps.io';
  const env = { ...azureSettings, PLATFORM_CMS_PRIVATE_BACKEND: backend };
  const server = await createAzurePlatformCmsOrigin(bundle, env, {
    authy: fakeAuthy,
    fetcher: () => assert.fail('An anonymous request must not reach the CMS backend.'),
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const anonymous = await new Promise((resolve, reject) => {
    request({ host: '127.0.0.1', port: server.address().port, path: page,
      headers: { Host: new URL(origin).host, Accept: 'text/html' } }, res => {
      res.resume();
      resolve(res);
    }).on('error', reject).end();
  });
  assert.equal(anonymous.statusCode, 303);
  assert.match(anonymous.headers.location, /^\/auth\/platform-cms\/sign-in\?/);
  for (const obstructed of [backend + '/', backend.replace('.internal.', '.'),
    backend.replace('ca-platform-cms-prod', 'ca-the-room-cms-prod'),
    backend.replace('7b7407c4', '7b7407c5')]) {
    await assert.rejects(createAzurePlatformCmsOrigin(bundle, { ...env, PLATFORM_CMS_PRIVATE_BACKEND: obstructed }),
      /exact private CMS origin/);
  }
});

test('the Azure pilot refuses a different verified Authy subject before loading any CMS data', async t => {
  let grants = 0;
  const { send, api } = await fixture(t, azureSettings, {
    ...fakeAuthy,
    validate: async () => ({ sub: '66666666-6666-4666-8666-666666666602' }),
    redeem: async () => {
      grants++;
      return Response.json({ token_type: 'Bearer', access_token: 'cms-fixture-token',
        refresh_token: 'r'.repeat(43), expires_in: 300 });
    },
  });
  const result = await send(page, { headers: { Cookie: cookie } });
  assert.equal(result.status, 401);
  assert.doesNotMatch(result.data, /Privat CMS/);
  const apiResult = await send('/api/cms/platform/open', { method: 'POST', headers: {
    Cookie: cookie, Origin: origin, 'X-Requested-With': 'MRSoftware', 'Content-Type': 'application/json',
  }, body: {} });
  assert.equal(apiResult.status, 401);
  // Only the owner may ask Argos to translate.
  const translation = await send('/api/cms/platform/translate', { method: 'POST', headers: {
    Cookie: cookie, Origin: origin, 'X-Requested-With': 'MRSoftware', 'Content-Type': 'application/json',
  }, body: { context, document: 'home-page', from: 'da', to: 'en', texts: ['Hej'] } });
  assert.equal(translation.status, 401);
  assert.equal(api.calls.length, 0);

  const authRoute = '/auth/platform-cms';
  const start = await send(authRoute + '/sign-in');
  const state = new URL(start.headers.location).searchParams.get('state');
  const response = await send(authRoute + '/callback?' + new URLSearchParams({ code: 'cms-fixture-authorization-code', state }),
    { headers: { Cookie: start.headers['set-cookie'][0].split(';')[0] } });
  assert.equal(grants, 1);
  assert.equal(response.status, 503);
  assert.equal(response.headers['set-cookie'].length, 1);
  assert.match(response.headers['set-cookie'][0], /^__Host-mr-platform-cms-login=;/);
});

test('Room Azure origin refuses the MR bundle and pins the Room origin and backend independently', async t => {
  const bundle = await mkdtemp(join(tmpdir(), 'cms-origin-room-'));
  t.after(() => rm(bundle, { recursive:true, force:true }));
  await writeFile(join(bundle, 'assets.json'), '[]');
  await writeFile(join(bundle, 'index.html'), '<h1>MR Software</h1>');
  const roomBackend = 'https://ca-the-room-cms-prod.internal.fixture1.swedencentral.azurecontainerapps.io';
  const env = {
    ...settings,
    ROOM_CMS_BROWSER: 'true', ROOM_CMS_OWNER_OBJECT_ID: roomOwnerId,
    PLATFORM_CMS_AUTHY_CLIENT_ID: roomCmsClient, PLATFORM_CMS_INSTALLATION_ID: roomInstallationId,
    PLATFORM_CMS_ORGANIZATION_ID: '1f6cd8b0-dff1-4f38-94b0-073cc61c93eb',
    PLATFORM_CMS_CATALOGUE_VERSION: 'dff828e197c75e55bfe0280a8f771ae709afad1cc8ea84fe6bc81cd043a27c63',
    AUTHY_CLIENT_ID: '07f7a70a-bb65-47a9-9bb1-267d20a82461',
    PLATFORM_CMS_PRIVATE_BACKEND: roomBackend,
    ROOM_CMS_PRIVATE_BACKEND_SHA256: createHash('sha256').update(roomBackend).digest('hex'),
  };
  const roomAuthy = { ...fakeAuthy, validate: async (token, config) => token === 'cms-fixture-token' && config.clientId === roomCmsClient ? { sub: roomOwnerId } : null };
  await assert.rejects(createAzurePlatformCmsOrigin(bundle, env), /requires its own bundle/);
  await writeFile(join(bundle, 'index.html'), '<main data-room-cms-bundle="text-v1">Room fixture</main>');
  await mkdir(join(bundle, '_astro'));
  await writeFile(join(bundle, '_astro', 'fixture.webp'), 'image fixture');
  await writeFile(join(bundle, 'assets.json'), '["_astro/fixture.webp"]');
  for (const change of [{ PLATFORM_CMS_PRIVATE_BACKEND: privateBackend }, { ROOM_CMS_PRIVATE_BACKEND_SHA256: 'a'.repeat(64) }]) {
    await assert.rejects(createAzurePlatformCmsOrigin(bundle, { ...env, ...change }), /exact private CMS origin/);
  }
  for (const refused of [
    'https://ca-the-room-cms-prod.fixture1.swedencentral.azurecontainerapps.io',
    'https://ca-platform-cms-prod.internal.fixture1.swedencentral.azurecontainerapps.io',
    'http://ca-the-room-cms-prod.internal.fixture1.swedencentral.azurecontainerapps.io',
  ]) {
    await assert.rejects(createAzurePlatformCmsOrigin(bundle, {
      ...env,
      PLATFORM_CMS_PRIVATE_BACKEND: refused,
      ROOM_CMS_PRIVATE_BACKEND_SHA256: createHash('sha256').update(refused).digest('hex'),
    }), /exact private CMS origin/);
  }
  await createAzurePlatformCmsOrigin(bundle, {
    ...env,
    PLATFORM_CMS_PRIVATE_BACKEND: 'https://ca-the-room-cms-prod.internal.example-1a2b3c4d.swedencentral.azurecontainerapps.io',
    ROOM_CMS_PRIVATE_BACKEND_SHA256: createHash('sha256').update('https://ca-the-room-cms-prod.internal.example-1a2b3c4d.swedencentral.azurecontainerapps.io').digest('hex'),
  }).then(server => server.close());
  await assert.rejects(createAzurePlatformCmsOrigin(bundle, { ...env, MR_CMS_BROWSER_PUBLISH: 'true' }), /must not enable/);
  const server = await createAzurePlatformCmsOrigin(bundle, env, { authy: roomAuthy,
    fetcher: () => assert.fail('The page must not fetch drafts before the user requests them.') });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  function send(path, headers = {}) {
    return new Promise((resolve, reject) => {
      const req = request({ host:'127.0.0.1', port:server.address().port, path,
        headers: { Host:'cms.hernordic.com', ...headers } }, response => {
        let data = '';
        response.setEncoding('utf8');
        response.on('data', chunk => { data += chunk; });
        response.on('end', () => {
          const headers = new Headers();
          for (let i = 0; i < response.rawHeaders.length; i += 2)
            headers.append(response.rawHeaders[i], response.rawHeaders[i + 1]);
          resolve(new Response(data || null, { status:response.statusCode, headers }));
        });
      });
      req.on('error', reject);
      req.end();
    });
  }
  const roomCookie = { Cookie: '__Host-room-cms=cms-fixture-token' };
  const old = { ...roomCookie, Host: 'cms.theroom.mrsoftware.dk' };
  for (const path of ['/', '/cms', '/cms/']) {
    const link = await send(path, old);
    assert.equal(link.status, 302);
    assert.equal(link.headers.get('location'), 'https://cms.hernordic.com/cms/');
    assert.equal(link.headers.has('set-cookie'), false);
  }
  for (const path of ['/cms/?code=test', '/auth/room-cms/callback?code=test', '/api/cms/room/read', '/cms-media/../cms/'])
    assert.equal((await send(path, old)).status, 404);
  const page = await send('/cms/', roomCookie);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /Room fixture/);
  assert.equal(page.headers.get('cache-control'), 'private, no-store');
  assert.equal((await send('/cms/', { Cookie: cookie })).status, 401);
  assert.equal((await send('/cms/', { ...roomCookie, Host:'cms.mrsoftware.dk', 'X-Forwarded-Host':'cms.hernordic.com' })).status, 404);
  assert.equal((await send('/backoffice/cms/platform/', roomCookie)).status, 404);
  const image = await send('/cms/assets/_astro/fixture.webp');
  assert.equal(image.status, 200);
  assert.equal(image.headers.get('content-type'), 'image/webp');
  assert.equal((await send('/cms/assets/_astro/other.webp')).status, 404);
  assert.equal((await send('/api/website/published-home')).status, 404);
});

test('Room origin frames the shop page and passes on only the shop answers it reads', async t => {
  const bundle = await mkdtemp(join(tmpdir(), 'cms-origin-room-preview-'));
  t.after(() => rm(bundle, { recursive: true, force: true }));
  const roomBackend = 'https://ca-the-room-cms-prod.internal.fixture1.swedencentral.azurecontainerapps.io';
  await mkdir(join(bundle, '_astro'));
  await mkdir(join(bundle, 'preview'));
  await writeFile(join(bundle, 'index.html'), '<main data-room-cms-bundle="text-v1">Room fixture</main>');
  await writeFile(join(bundle, 'preview.html'), '<html data-room-preview="v1">Shop fixture</html>');
  await writeFile(join(bundle, 'preview', 'film-1.mp4'), '0123456789');
  await writeFile(join(bundle, 'preview', 'index-1.js'), 'export {};');
  await writeFile(join(bundle, 'assets.json'), '["preview/film-1.mp4","preview/index-1.js"]');
  const env = { ...settings, ROOM_CMS_BROWSER: 'true', ROOM_CMS_OWNER_OBJECT_ID: roomOwnerId,
    PLATFORM_CMS_AUTHY_CLIENT_ID: roomCmsClient, PLATFORM_CMS_INSTALLATION_ID: roomInstallationId,
    PLATFORM_CMS_ORGANIZATION_ID: '1f6cd8b0-dff1-4f38-94b0-073cc61c93eb',
    PLATFORM_CMS_CATALOGUE_VERSION: 'dff828e197c75e55bfe0280a8f771ae709afad1cc8ea84fe6bc81cd043a27c63',
    AUTHY_CLIENT_ID: '07f7a70a-bb65-47a9-9bb1-267d20a82461', PLATFORM_CMS_PRIVATE_BACKEND: roomBackend,
    ROOM_CMS_PRIVATE_BACKEND_SHA256: createHash('sha256').update(roomBackend).digest('hex') };
  const asked = [];
  let signedIn = true, answer;
  const server = await createAzurePlatformCmsOrigin(bundle, env, {
    authy: { ...fakeAuthy, active: async () => signedIn, validate: async token => token === 'cms-fixture-token' ? { sub: roomOwnerId } : null },
    fetcher: async (url, init) => { asked.push({ url: String(url), init }); return answer(new URL(url)); } });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const send = (path, { headers = {}, method = 'GET', cookie = '__Host-room-cms=cms-fixture-token' } = {}) => new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port: server.address().port, path, method,
      headers: { Host: 'cms.hernordic.com', ...(cookie ? { Cookie: cookie } : {}), ...headers } }, response => {
      const chunks = [];
      response.on('data', chunk => chunks.push(chunk));
      response.on('end', () => resolve({ status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks).toString() }));
    });
    req.on('error', reject);
    req.end();
  });

  // Only the page beside it may frame the preview, and only it: the editor itself still refuses every frame.
  const preview = await send('/cms/preview/');
  assert.equal(preview.status, 200);
  assert.match(preview.body, /Shop fixture/);
  assert.equal(preview.headers['x-frame-options'], 'SAMEORIGIN');
  assert.equal(preview.headers['cache-control'], 'private, no-store');
  assert.match(preview.headers['content-security-policy'], /default-src 'none'.*connect-src 'self'.*frame-ancestors 'self'.*form-action 'none'/);
  const editor = await send('/cms/');
  assert.equal(editor.headers['x-frame-options'], 'DENY');
  assert.match(editor.headers['content-security-policy'], /frame-src 'self'; frame-ancestors 'none'/);
  assert.equal((await send('/cms/preview/', { method: 'HEAD' })).status, 200);
  assert.equal((await send('/cms/preview/', { cookie: '' })).status, 401);
  assert.equal((await send('/cms/preview/?draft=1')).status, 404);
  signedIn = false;
  assert.equal((await send('/cms/preview/')).status, 401);
  signedIn = true;

  const script = await send('/cms/assets/preview/index-1.js');
  assert.equal(script.headers['cache-control'], 'private, max-age=31536000, immutable');
  assert.equal(script.headers['x-frame-options'], 'DENY');
  const film = range => send('/cms/assets/preview/film-1.mp4', { headers: range ? { Range: range } : {} });
  const whole = await film();
  assert.deepEqual([whole.status, whole.headers['content-type'], whole.headers['accept-ranges'], whole.body], [200, 'video/mp4', 'bytes', '0123456789']);
  for (const [range, body, part] of [['bytes=0-1', '01', 'bytes 0-1/10'], ['bytes=7-', '789', 'bytes 7-9/10'], ['bytes=-3', '789', 'bytes 7-9/10'], ['bytes=8-99', '89', 'bytes 8-9/10']]) {
    const answered = await film(range);
    assert.deepEqual([answered.status, answered.body, answered.headers['content-range']], [206, body, part]);
  }
  assert.equal((await film('bytes=10-')).status, 416);

  answer = () => Response.json({ catalogue: [] }, { headers: { 'X-Shoppy-Shipping': 'shipmondo', 'X-Shoppy-Delivery-Rehearsal': 'maybe', 'Set-Cookie': 'a=b' } });
  for (const path of ['/api/shop/the-room/storefront', '/api/shop/the-room/storefront?locale=en', '/api/shop/the-room/storefront?locale=en&productSku=CREATE-C34063-MINT',
    '/api/shop/the-room/editorial', '/api/shop/the-room/banner', '/api/shop/the-room/group-buys', '/api/room-club-enabled', '/api/room-newsletter-enabled', '/api/v1/shop/the-room/accounty']) {
    asked.length = 0;
    const read = await send(path, { headers: { Authorization: 'Bearer secret' } });
    assert.deepEqual([read.status, read.body], [200, '{"catalogue":[]}'], path);
    assert.equal(read.headers['x-shoppy-shipping'], 'shipmondo');
    assert.equal(read.headers['x-shoppy-delivery-rehearsal'], undefined);
    assert.equal(read.headers['set-cookie'], undefined);
    assert.equal(read.headers['cache-control'], 'private, no-store');
    assert.deepEqual(asked.map(({ url }) => url), [roomShopOrigin(env) + path]);
    // The shop hears nothing about who is asking.
    assert.deepEqual([asked[0].init.method, asked[0].init.credentials, asked[0].init.headers, asked[0].init.body], ['GET', 'omit', { Accept: 'application/json' }, undefined]);
  }
  asked.length = 0;
  for (const path of ['/api/shop/the-room/orders', '/api/shop/other/storefront', '/api/shop/the-room/storefront?locale=en&locale=en', '/api/shop/the-room/storefront?token=1',
    '/api/shop/the-room/storefront?productSku=a%2Fb', '/api/room-club-enabled?x=1', '/api/shop/the-room/media/abc', '/api/shop/the-room/media/' + 'a'.repeat(64) + '?size=1', '/api/v1/shop/the-room/accounty/orders',
    '/api/shop/the-room/group-buys/11111111-1111-4111-8111-111111111111', '/api/shop/the-room/group-buys/11111111-1111-4111-8111-111111111111/places',
    '/api/shop/the-room/group-buys?token=1', '/api/shop/the-room/group-place'])
    assert.equal((await send(path)).status, 404, path);
  for (const path of ['storefront', 'group-buys']) assert.equal((await send('/api/shop/the-room/' + path, { method: 'POST' })).status, 405);
  assert.equal((await send('/api/shop/the-room/storefront', { cookie: '' })).status, 401);
  assert.equal((await send('/api/shop/the-room/storefront', { headers: { Host: 'cms.mrsoftware.dk' } })).status, 404);
  assert.deepEqual(asked, []);

  // An empty shop is an answer; the previous address answers during the move; anything else is a fault.
  answer = () => Response.json({ code: 'no_product', detail: 'internal' }, { status: 404 });
  const none = await send('/api/shop/the-room/storefront');
  assert.deepEqual([none.status, none.body], [404, '{"code":"no_product"}']);
  answer = () => Response.json({ detail: 'internal' }, { status: 404 });
  assert.doesNotMatch((await send('/api/shop/the-room/storefront')).body, /internal/);
  answer = url => url.origin === roomShopOrigin(env) ? new Response('down', { status: 503 }) : Response.json({ catalogue: ['old'] });
  assert.equal((await send('/api/shop/the-room/storefront')).body, '{"catalogue":["old"]}');
  answer = () => new Response('<h1>Error</h1>', { status: 500 });
  assert.equal((await send('/api/shop/the-room/storefront')).status, 503);

  const key = 'a'.repeat(64);
  answer = () => new Response(new Uint8Array([1, 2, 3]), { headers: { 'Content-Type': 'image/webp', 'Set-Cookie': 'a=b' } });
  const photo = await send('/api/shop/the-room/media/' + key);
  assert.deepEqual([photo.status, photo.headers['content-type'], photo.headers['cache-control'], photo.headers['set-cookie']],
    [200, 'image/webp', 'private, max-age=31536000, immutable', undefined]);
  assert.equal((await send('/api/shop/the-room/cms/images/day')).headers['cache-control'], 'private, no-store');
  answer = () => new Response('<script></script>', { headers: { 'Content-Type': 'text/html' } });
  assert.notEqual((await send('/api/shop/the-room/media/' + key)).status, 200);
});

test('Room origin returns only the checked published headline and lead to the shop', async t => {
  const bundle = await mkdtemp(join(tmpdir(), 'cms-origin-room-published-'));
  t.after(() => rm(bundle, { recursive: true, force: true }));
  await writeFile(join(bundle, 'assets.json'), '[]');
  await writeFile(join(bundle, 'index.html'), '<main data-room-cms-bundle="text-v1">Room fixture</main>');
  const roomBackend = 'https://ca-the-room-cms-prod.internal.fixture1.swedencentral.azurecontainerapps.io';
  const catalogue = 'dff828e197c75e55bfe0280a8f771ae709afad1cc8ea84fe6bc81cd043a27c63';
  const revision = '55555555-5555-4555-8555-555555555555';
  const shop = roomShopOrigin();
  const published = {
    schemaVersion: 'v2',
    target: { organizationId: '1f6cd8b0-dff1-4f38-94b0-073cc61c93eb', applicationId: 'shoppy', installationId: roomInstallationId },
    document: 'page-room-home', revision, catalogueVersion: catalogue, publishedAt: '2026-12-21T08:04:40Z',
    locales: {
      da: { fields: { cms_2b3zvb6f: { kind: 'plain', text: 'Udgivet overskrift' }, cms_a6d8pmjn: { kind: 'plain', text: 'Udgivet indledning' } } },
      en: { fields: { cms_2b3zvb6f: { kind: 'plain', text: 'Published heading' }, cms_a6d8pmjn: { kind: 'plain', text: 'Published lead' } } },
    },
  };
  const calls = [];
  let next = () => Response.json(published);
  const server = await createAzurePlatformCmsOrigin(bundle, {
    ...settings, ROOM_CMS_BROWSER: 'true', ROOM_CMS_OWNER_OBJECT_ID: roomOwnerId,
    PLATFORM_CMS_AUTHY_CLIENT_ID: roomCmsClient, PLATFORM_CMS_INSTALLATION_ID: roomInstallationId,
    PLATFORM_CMS_ORGANIZATION_ID: '1f6cd8b0-dff1-4f38-94b0-073cc61c93eb', PLATFORM_CMS_CATALOGUE_VERSION: catalogue,
    AUTHY_CLIENT_ID: '07f7a70a-bb65-47a9-9bb1-267d20a82461', PLATFORM_CMS_PRIVATE_BACKEND: roomBackend,
    ROOM_CMS_PRIVATE_BACKEND_SHA256: createHash('sha256').update(roomBackend).digest('hex'),
  }, { fetcher: (url, init) => {
    const headers = new Headers(init.headers);
    calls.push({ href: url.href, method: init.method, authorization: headers.get('authorization'),
      cookie: headers.get('cookie'), redirect: init.redirect, credentials: init.credentials });
    return next();
  } });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  function send(path, { method = 'GET', headers = {} } = {}) {
    return new Promise((resolve, reject) => {
      const req = request({ host: '127.0.0.1', port: server.address().port, path, method,
        headers: { Host: 'cms.hernordic.com', ...headers } }, response => {
        let data = '';
        response.setEncoding('utf8');
        response.on('data', chunk => { data += chunk; });
        response.on('end', () => resolve({ status: response.statusCode, headers: response.headers, data }));
      });
      req.on('error', reject);
      req.end();
    });
  }
  const ok = await send('/api/cms/room-published', { headers: { Origin: 'https://evil.example' } });
  assert.equal(ok.status, 200);
  assert.equal(ok.headers['access-control-allow-origin'], shop);
  assert.equal(ok.headers['cache-control'], 'private, no-store');
  assert.doesNotMatch(ok.data, /Room fixture|Privat kladde/);
  const body = JSON.parse(ok.data);
  assert.equal(body.revision, revision);
  assert.equal(body.locales.da.fields.cms_2b3zvb6f.text, 'Udgivet overskrift');
  assert.equal(body.locales.en.fields.cms_a6d8pmjn.text, 'Published lead');
  assert.deepEqual(Object.keys(body.locales.da.fields), ['cms_2b3zvb6f', 'cms_a6d8pmjn']);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].href, roomBackend + '/api/cms/room-published');
  assert.equal(calls[0].method, 'GET');
  assert.equal(calls[0].authorization, null);
  assert.equal(calls[0].cookie, null);
  assert.equal(calls[0].redirect, 'manual');
  assert.equal(calls[0].credentials, 'omit');

  next = () => Response.json({ ...published, locales: { ...published.locales, da: { fields: {
    ...published.locales.da.fields, cms_zfnk32tt: { kind: 'plain', text: 'Privat kladde fra The Room' },
  } } } });
  const extra = await send('/api/cms/room-published');
  assert.equal(extra.status, 404);
  assert.equal(extra.headers['access-control-allow-origin'], shop);
  assert.doesNotMatch(extra.data, /Privat kladde fra The Room|Udgivet overskrift/);
  assert.equal(JSON.parse(extra.data).error.code, 'not_published');

  next = () => new Response(JSON.stringify({ draft: 'Privat kladde fra The Room' }), { status: 404, headers: { 'content-type': 'application/json' } });
  const absent = await send('/api/cms/room-published');
  assert.equal(absent.status, 404);
  assert.equal(absent.headers['access-control-allow-origin'], shop);
  assert.doesNotMatch(absent.data, /Privat kladde/);

  const before = calls.length;
  assert.equal((await send('/api/cms/room-published?draft=1')).status, 404);
  assert.equal((await send('/api/cms/room-published', { method: 'POST' })).status, 404);
  assert.equal(calls.length, before);
  next = () => Response.json(published);
  const asset = '/cms-media/ast_' + 'a'.repeat(64);
  next = () => new Response('part', { status: 206, headers: { 'content-type': 'video/mp4', 'content-range': 'bytes 0-3/9' } });
  const clip = await send(asset, { headers: { Range: 'bytes=0-3', Cookie: '__Host-room-cms=cms-fixture-token' } });
  assert.deepEqual([clip.status, clip.data, clip.headers['content-type'], clip.headers['content-range'], clip.headers['content-length']],
    [206, 'part', 'video/mp4', 'bytes 0-3/9', '4']);
  assert.deepEqual([calls.at(-1).href, calls.at(-1).cookie, calls.at(-1).authorization], [roomBackend + asset, null, null]);
  const old = { Host: 'cms.theroom.mrsoftware.dk', Cookie: 'untrusted=fixture', Range: 'bytes=0-3' };
  const oldClip = await send(asset, { headers: old });
  assert.equal(oldClip.status, 206);
  assert.equal(oldClip.data, 'part');
  assert.equal(calls.at(-1).cookie, null);
  next = () => Response.json(published);
  const oldCopy = await send('/api/cms/room-published', { headers: old });
  assert.equal(oldCopy.status, 200);
  assert.equal(JSON.parse(oldCopy.data).revision, revision);
  assert.equal(calls.at(-1).cookie, null);
  const sent = calls.length;
  assert.equal((await send('/cms/', { method: 'POST', headers: old })).status, 404);
  assert.equal((await send(asset + '?draft=1')).status, 404);
  assert.equal((await send(asset, { method: 'POST' })).status, 404);
  assert.equal(calls.length, sent);
  next = () => Response.json(published);
  const head = await send('/api/cms/room-published', { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(head.data, '');
  assert.equal(head.headers['access-control-allow-origin'], shop);
  next = () => Response.json(published);
  assert.equal((await send('/api/cms/room-published', { headers: { Origin: shop } })).headers['access-control-allow-origin'], shop);
  assert.equal((await send('/api/cms/room-published', { headers: { Origin: roomShopLegacyOrigin } })).headers['access-control-allow-origin'], roomShopLegacyOrigin);
});

test('the homepage preview serves the team and journey photos', async t => {
  const bundle = await mkdtemp(join(tmpdir(), 'cms-origin-jpeg-'));
  t.after(() => rm(bundle, { recursive: true, force: true }));
  const photos = [
    ['homepage-preview/assets/images/home/rasmus.jpg', 'image/jpeg'],
    ['homepage-preview/css/homepage.css', 'text/css; charset=utf-8'],
    ['homepage-preview/assets/hero/editorial/workslip-wide.6c8cadfa56e8.webp', 'image/webp'],
    ...['ramp', 'transit', 'received'].flatMap(name => ['', '-mobile'].map(size =>
      [`homepage-preview/assets/images/stories/shipment/${name}${size}.webp`, 'image/webp'])),
  ];
  await writeFile(join(bundle, 'index.html'), '<h1>Privat CMS</h1>');
  await writeFile(join(bundle, 'assets.json'), JSON.stringify(photos.map(([photo]) => photo)));
  for (const [photo] of photos) {
    await mkdir(dirname(join(bundle, photo)), { recursive: true });
    await writeFile(join(bundle, photo), Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
  }
  const server = await createAzurePlatformCmsOrigin(bundle, azureSettings, {
    authy: fakeAuthy,
    fetcher: () => assert.fail('The photo request must not reach the CMS backend.'),
    backendFingerprint: createHash('sha256').update(privateBackend).digest('hex'),
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  for (const [photo, type] of photos) {
    const image = await new Promise((resolve, reject) => {
      request({ host: '127.0.0.1', port: server.address().port,
        path: page + 'assets/' + photo, headers: { Host: new URL(origin).host } }, response => {
        response.resume();
        response.on('end', () => resolve(response));
      }).on('error', reject).end();
    });
    assert.equal(image.statusCode, 200, photo);
    assert.equal(image.headers['content-type'], type, photo);
    assert.equal(image.headers['x-content-type-options'], 'nosniff');
  }
});
