import { createHash } from 'node:crypto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { packageRoomCmsBrowser } from '../tools/package-azure-platform-cms-room.mjs';
import { applyRoomTranslation, rememberRoomRelease, roomDraftContent, roomDraftRevision, roomPreviewCopy, roomRollbackTarget, roomTexts, roomTranslationRequest } from '../cms/room-browser/room-editor.js';
import { createAzurePlatformCmsOrigin } from '../tools/azure-platform-cms-origin.mjs';
import { projectRoomModules, readRoomModulesPublished, roomCmsClient, roomInstallationId, roomOwnerId } from '../cms/platform-cms.mjs';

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
  assert.equal(response.headers.get('access-control-allow-origin'), 'https://theroom.mrsoftware.dk');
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

test('the Room editor retries only a transient draft read, once', async () => {
  const { roomCmsRequest } = await import('../cms/room-browser/room-editor.js');
  const expected = { record };
  const failed = () => new Response('Temporarily unavailable', { status: 503 });
  for (const firstFailure of [failed, () => { throw new TypeError('Fixture: failed to fetch'); }]) {
    const paths = [];
    const result = await roomCmsRequest('open', {}, async (path, request) => {
      paths.push(path);
      assert.equal(request.credentials, 'same-origin');
      assert.equal(request.redirect, 'error');
      return paths.length === 1 ? firstFailure() : Response.json(expected);
    });
    assert.deepEqual(result, expected);
    assert.deepEqual(paths, ['/api/cms/room/open', '/api/cms/room/open']);
  }
  let calls = 0;
  await assert.rejects(roomCmsRequest('open', {}, async () => { ++calls; return failed(); }), /platform_unavailable/);
  assert.equal(calls, 2);
  for (const operation of ['draft', 'publish-room', 'rollback-room']) {
    calls = 0;
    await assert.rejects(roomCmsRequest(operation, {}, async () => { ++calls; return failed(); }), /platform_unavailable/);
    assert.equal(calls, 1);
  }
  for (const [status, code] of [[401, 'sign_in_required'], [403, 'forbidden'], [409, 'stale_catalogue']]) {
    calls = 0;
    await assert.rejects(roomCmsRequest('open', {}, async () => { ++calls; return Response.json({ error: { code } }, { status }); }), new RegExp(code));
    assert.equal(calls, 1);
  }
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
  assert.equal(danish.eyebrow, 'Kompakt. Enkel. Klar.');
  assert.equal(danish.action, 'Se blenderne');
  assert.equal(english.headline, 'New heading');
  assert.equal(english.lead, 'New intro');
  assert.equal(english.body, 'Find your favourite from our two models.');
  assert.equal(english.action, 'See the blenders');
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

test('the packaged Room bundle is marked and is not the MR Software editor', async t => {
  const output = await mkdtemp(join(tmpdir(), 'room-bundle-'));
  t.after(() => rm(output, { recursive: true, force: true }));
  await rm(output, { recursive: true, force: true });
  await packageRoomCmsBrowser(source, output);
  const html = await readFile(join(output, 'index.html'), 'utf8');
  const manifest = JSON.parse(await readFile(join(output, 'assets.json'), 'utf8'));
  assert.match(html, /data-room-cms-bundle="text-v1"/);
  assert.doesNotMatch(html, /Redigér webstedet|Udgiv forsiden|\/backoffice\/cms\/platform\//);
  assert.deepEqual(manifest, ['_astro/geist-variable.woff2', '_astro/newsreader.woff2', '_astro/room-editor.css', '_astro/room-editor.js', '_astro/room-modules.js', '_astro/section-templates.js']);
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
    fetcher: () => assert.fail('Opening the page must not read the draft.'),
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const send = path => new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port: server.address().port, path,
      headers: { Host: 'cms.theroom.mrsoftware.dk', Cookie: '__Host-room-cms=room-token' } }, response => {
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
});

test('the Room image build stays separate from the MR Software editor image', async () => {
  const room = await readFile(new URL('../Dockerfile.azure-platform-cms-room', import.meta.url), 'utf8');
  const website = await readFile(new URL('../Dockerfile.azure-platform-cms', import.meta.url), 'utf8');
  assert.match(room, /package-azure-platform-cms-room\.mjs cms\/room-browser/);
  assert.doesNotMatch(room, /ROOM_CMS_BROWSER|MR_CMS_BROWSER_PUBLISH|MR_CMS_PUBLIC_HOME_RELAY|cms-browser-tunnel|build:commercial/);
  assert.match(website, /package-azure-platform-cms\.mjs/);
  assert.doesNotMatch(website, /package-azure-platform-cms-room|cms\/room-browser/);
  const workflow = await readFile(new URL('../.github/workflows/cms-room-browser-azure.yml', import.meta.url), 'utf8');
  assert.match(workflow, /Dockerfile\.azure-platform-cms-room/);
  assert.match(workflow, /the-room-cms-browser-\$\{\{ github\.sha \}\}/);
  assert.doesNotMatch(workflow, /platform-cms-browser-\$\{\{ github\.sha \}\}/);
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
