import { once } from 'node:events';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { validRoomBlocks } from '../../cms/room-browser/room-contract.js';

const files = new Map([
  ['/cms/assets/_astro/section-templates.js', ['section-templates.js', 'text/javascript']],
  ['/cms/assets/_astro/room-contract.js', ['room-contract.js', 'text/javascript']],
  ['/cms/', ['index.html', 'text/html']],
  ['/cms/assets/_astro/room-editor.css', ['room-editor.css', 'text/css']],
  ['/cms/assets/_astro/room-editor.js', ['room-editor.js', 'text/javascript']],
  ['/cms/assets/_astro/room-modules.js', ['room-modules.js', 'text/javascript']],
]);
const fonts = new Map([
  ['/cms/assets/_astro/newsreader.woff2', 'newsreader.woff2'],
  ['/cms/assets/_astro/geist-variable.woff2', 'geist-variable.woff2'],
]);
const catalogueVersion = 'dff828e197c75e55bfe0280a8f771ae709afad1cc8ea84fe6bc81cd043a27c63';
const fixtureField = { id: 'cms_2b3zvb6f', label: 'Overskrift', kind: 'plain', maxLength: 100,
  defaults: { da: { text: 'Den eksisterende hero' }, en: { text: 'Existing hero' } } };

async function serve() {
  const server = createServer(async (req, res) => {
    const file = files.get(req.url);
    if (file) {
      res.writeHead(200, { 'content-type': file[1], 'content-security-policy': "default-src 'self'; img-src 'self' blob:; media-src blob:; form-action 'none'" });
      res.end(await readFile(new URL('../../cms/room-browser/' + file[0], import.meta.url)));
    } else if (fonts.has(req.url)) {
      res.writeHead(200, {'content-type':'font/woff2'});
      res.end(await readFile(new URL('../../assets/fonts/' + fonts.get(req.url), import.meta.url)));
    } else res.writeHead(404).end();
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  return server;
}

test('Room CMS inserts bilingual modules, changes order, and saves without publishing', async ({ page }) => {
  let state = { version: null, draft: null, publishedRevision: null, canRollback: false };
  let releaseCalls = 0;
  const server = await serve();
  try {
    await page.route('**/api/cms/room/*', async route => {
      const op = new URL(route.request().url()).pathname.split('/').at(-1);
      const body = route.request().postDataJSON();
      if (op === 'open') return route.fulfill({ json: {context: {catalogueVersion}, canEdit: true, canPublish: true,
        record: {catalogueVersion, fields: [fixtureField]} } });
      if (op === 'room-modules-read') return route.fulfill({ json: state });
      if (op === 'room-modules-draft') {
        expect(body.expectedVersion).toBe(state.version);
        state = {...state, version: randomUUID(), draft: {revision: randomUUID(), blocks: body.blocks}};
        return route.fulfill({ json: state });
      }
      if (op === 'room-modules-publish') {
        releaseCalls++;
        expect(body.revision).toBe(state.draft.revision);
        expect(body.expectedVersion).toBe(state.version);
        expect(body.confirmed).toBe(true);
        state = {...state, publishedRevision: body.revision, canRollback: true};
        return route.fulfill({ json: state });
      }
      if (op === 'room-modules-rollback') {
        expect(body.revision).toBe(state.publishedRevision);
        expect(body.confirmed).toBe(true);
        state = {...state, version: randomUUID(), publishedRevision:null, canRollback:false};
        return route.fulfill({ json: state });
      }
      return route.fulfill({status: 404});
    });
    await page.goto('http://127.0.0.1:' + server.address().port + '/cms/');
    const cms = page.getByRole('region', {name:'Indholdsmoduler'});
    const preview = cms.locator('[data-module-preview]');
    await cms.getByRole('button', {name:'Tilføj tekstsektion'}).click();
    await cms.getByLabel('Overskrift · Dansk', {exact:true}).fill('En enkel morgen');
    await cms.getByLabel('Tekst · Dansk', {exact:true}).fill('Vores morgenrutine begynder her.');
    await expect(preview.getByRole('heading', {name:'En enkel morgen'})).toBeVisible();

    await cms.getByRole('button', {name:'Tilføj spørgsmål og svar'}).click();
    await cms.getByLabel('Spørgsmål · Dansk', {exact:true}).fill('Hvordan bruges den?');
    await cms.getByLabel('Svar · Dansk', {exact:true}).fill('Læs produktets vejledning.');
    await preview.getByText('Hvordan bruges den?', {exact:true}).click();
    await expect(preview.getByText('Læs produktets vejledning.')).toBeVisible();
    await cms.getByRole('button', {name:'Flyt modul 2 op'}).click();
    await expect(preview.locator('section').first()).toHaveAttribute('data-kind', 'faq');
    await cms.getByLabel('Visning').selectOption('phone');
    await expect(preview).toHaveAttribute('data-width', 'phone');
    expect(await preview.evaluate(el => el.getBoundingClientRect().width)).toBeLessThanOrEqual(390);
    await cms.getByRole('button', {name:'Gem modulkladde'}).click();
    await expect(cms.getByRole('status')).toContainText('både dansk og engelsk');

    await cms.getByLabel('Sprog').selectOption('en');
    await cms.getByLabel('Overskrift · English', {exact:true}).fill('A simple morning');
    await cms.getByLabel('Tekst · English', {exact:true}).fill('Our morning routine starts here.');
    await cms.getByLabel('Spørgsmål · English', {exact:true}).fill('How do I use it?');
    await cms.getByLabel('Svar · English', {exact:true}).fill('Read the product instructions.');
    await expect(preview.getByRole('heading', {name:'A simple morning'})).toBeVisible();

    await cms.getByRole('button', {name:'Tilføj fremhævet boks'}).click();
    await expect(preview.getByText('See the Mint blender', {exact:true})).toBeVisible();
    await cms.getByRole('button', {name:'Fjern modul 3'}).click();
    await cms.getByRole('button', {name:'Gem modulkladde'}).click();
    await expect(cms.getByRole('status')).toContainText('Butikken er uændret');
    expect(releaseCalls).toBe(0);
    expect(state.draft.blocks.map(x => x.kind)).toEqual(['faq', 'story']);

    await page.reload();
    await expect(preview.getByRole('heading', {name:'En enkel morgen'})).toBeVisible();
    await cms.getByRole('button', {name:'Tilføj produktfordele'}).click();
    const card = cms.getByRole('group',{name:'Fordel 1',exact:true});
    await card.getByLabel('Overskrift · Dansk').fill('Lille format');
    await card.getByLabel('Tekst · Dansk').fill('Passer på køkkenbordet');
    await expect(preview.locator('ul h3')).toHaveText(['Lille format']);
    await cms.getByRole('button', {name:'Tilføj trin for trin'}).click();
    const step = n => cms.getByRole('group',{name:'Trin ' + n,exact:true});
    await step(1).getByLabel('Overskrift · Dansk').fill('Vælg');
    await cms.getByRole('button',{name:'Tilføj trin',exact:true}).click();
    await step(2).getByLabel('Overskrift · Dansk').fill('Læs');
    await cms.getByLabel('Sprog').selectOption('en');
    await step(1).getByLabel('Overskrift · English').fill('Choose');
    await step(2).getByLabel('Overskrift · English').fill('Read');
    await cms.getByRole('button',{name:'Flyt trin 2 op'}).click();
    await expect(preview.locator('ol h3')).toHaveText(['Read','Choose']);
    await cms.getByRole('button',{name:'Tilføj kompakt knap'}).click();
    await cms.getByLabel('Knaptekst · English').fill('View Mint');
    await expect(preview.getByText('View Mint')).toBeVisible();
    await cms.getByLabel('Sprog').selectOption('da');
    await expect(preview.locator('ol h3')).toHaveText(['Læs','Vælg']);
    await cms.getByLabel('Knaptekst · Dansk').fill('Vis Mint');
    await expect(cms.getByRole('button',{name:'Udgiv moduler'})).toBeDisabled();
    await cms.getByRole('button', {name:'Gem modulkladde'}).click();
    await expect(cms.getByRole('status')).toContainText('Butikken er uændret');
    expect(releaseCalls).toBe(0);
    expect(state.draft.blocks.map(x => x.kind)).toEqual(['faq','story','benefits','steps','cta']);
    await page.reload();
    await expect(preview.getByText('Vis Mint')).toBeVisible();
    await expect(preview.locator('ol h3')).toHaveText(['Læs','Vælg']);
    await cms.getByRole('button', {name:'Udgiv moduler'}).click();
    await page.getByRole('dialog').getByRole('button', {name:'Annuller'}).click();
    expect(releaseCalls).toBe(0);
    await cms.getByRole('button', {name:'Udgiv moduler'}).click();
    await page.getByRole('dialog').getByRole('button', {name:'Bekræft', exact:true}).click();
    await expect(cms.getByRole('status')).toContainText('udgivet i butikken');
    expect(releaseCalls).toBe(1);
    await cms.getByRole('button',{name:'Fortryd moduludgivelsen'}).click();
    await page.getByRole('dialog').getByRole('button',{name:'Bekræft',exact:true}).click();
    await expect(cms.getByRole('status')).toContainText('Din kladde er uændret');
    await expect(preview.getByText('Vis Mint')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  } finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
});

test('Room CMS builds the five shop sections with approved pictures and saves them for both pages', async ({ page }) => {
  const ids = ['a', 'b', 'c'].map(letter => 'ast_' + letter.repeat(64));
  const [cup, lid, clip] = ids;
  const files = { [cup]: ['image/svg+xml', 'cup'], [lid]: ['image/svg+xml', 'lid'],
    [clip]: ['video/mp4', await readFile(new URL('../fixtures/room-clip.mp4', import.meta.url))] };
  const svg = color => `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="800" height="600" fill="${color}"/></svg>`;
  files[cup][1] = svg('#7fa08c'); files[lid][1] = svg('#c9a27a');
  let state = { version: null, draft: null, publishedRevision: null, canRollback: false };
  let refuse = '';
  const server = await serve();
  try {
    await page.route('**/api/cms/room/*', async route => {
      const op = new URL(route.request().url()).pathname.split('/').at(-1);
      const body = route.request().postDataJSON();
      if (op === 'open') return route.fulfill({ json: { context: { catalogueVersion }, canEdit: true, canPublish: true,
        record: { catalogueVersion, fields: [fixtureField] } } });
      if (op === 'room-modules-read') return route.fulfill({ json: state });
      if (op === 'room-media-list') return route.fulfill({ json: { assets: ids.map(assetId => ({ assetId, type: files[assetId][0] })) } });
      if (op === 'room-media-preview') {
        expect(Object.keys(body).sort()).toEqual(['assetId', 'context', 'document']);
        const [contentType, bytes] = files[body.assetId];
        return route.fulfill({ contentType, body: bytes });
      }
      if (op === 'room-modules-draft') {
        if (refuse) return route.fulfill({ status: 400, json: { error: { code: refuse } } });
        expect(validRoomBlocks(body.blocks)).toBe(true);
        state = { ...state, version: randomUUID(), draft: { revision: randomUUID(), blocks: body.blocks } };
        return route.fulfill({ json: state });
      }
      return route.fulfill({ status: 404, json: {} });
    });
    await page.goto('http://127.0.0.1:' + server.address().port + '/cms/');
    const cms = page.getByRole('region', { name: 'Indholdsmoduler' });
    const preview = cms.locator('[data-module-preview]');
    const language = value => cms.getByLabel('Sprog').selectOption(value);
    const module = number => cms.locator('[data-module-list] > fieldset').nth(number - 1);
    const part = (number, name) => module(number).getByRole('group', { name, exact: true });
    const choose = (scope, name) => scope.getByRole('button', { name, exact: true }).click();
    const save = async () => {
      await cms.getByRole('button', { name: 'Gem modulkladde' }).click();
      await expect(cms.getByRole('status')).toContainText('Butikken er uændret');
    };

    await cms.getByRole('button', { name: 'Tilføj kampagnebar' }).click();
    await expect(cms.getByRole('button', { name: 'Tilføj kampagnebar' })).toBeDisabled();
    await module(1).getByLabel('Kampagnen slutter').fill('2099-12-24T23:59');
    await module(1).getByRole('combobox', { name: 'Knap', exact: true }).selectOption('collection');
    await cms.getByRole('button', { name: 'Tilføj stort banner' }).click();
    await choose(module(2), 'Billede 1');
    // The owner sees the file at once, before anything is saved.
    await expect(preview.locator('.room-content-hero img')).toHaveJSProperty('naturalWidth', 800);
    await choose(module(2), 'Video 1');
    await expect(preview.locator('video')).toBeVisible();
    expect(state.draft).toBeNull();
    await module(2).getByRole('combobox', { name: 'Knap', exact: true }).selectOption('product');
    await cms.getByRole('button', { name: 'Tilføj tryghedsrække' }).click();
    await part(3, 'Løfte 2').getByLabel('Ikon').selectOption('returns');
    await expect(part(3, 'Løfte 2').getByRole('button', { name: 'Fjern løfte 2' })).toBeDisabled();
    await cms.getByRole('button', { name: 'Tilføj sammenligning' }).click();
    await module(4).getByLabel('Vises på').selectOption('product');
    await cms.getByRole('button', { name: 'Tilføj det følger med' }).click();
    await expect(module(5).getByLabel('Vises på')).toHaveValue('product');
    await choose(part(5, 'Del 1'), 'Billede 1');

    for (const [locale, suffix] of [['da', 'Dansk'], ['en', 'English']]) {
      await language(locale);
      const write = (scope, label, text) => scope.getByLabel(label + ' · ' + suffix, { exact: true }).first().fill(text + ' ' + locale);
      await write(module(1), 'Overskrift', 'Juletilbud');
      await write(module(2), 'Overskrift', 'Frisk hver morgen');
      await write(module(2), 'Beskriv billedet for blinde', 'Grøn kop');
      await write(module(3), 'Overskrift', 'Handl trygt');
      for (const n of [1, 2]) await write(part(3, 'Løfte ' + n), 'Overskrift', 'Eksempel ' + n);
      await write(module(4), 'Overskrift', 'Se forskellen');
      await write(module(4), 'Navn på den anden side', 'Alternativ');
      for (const n of [1, 2]) for (const side of ['Vores', 'Den anden']) await write(part(4, 'Række ' + n), side, side + ' ' + n);
      for (const n of [1, 2]) {
        await write(part(5, 'Del ' + n), 'Overskrift', 'Del ' + n);
        await write(part(5, 'Del ' + n), 'Beskriv billedet for blinde', 'Billede ' + n);
      }
    }
    await cms.getByRole('button', { name: 'Gem modulkladde' }).click();
    await expect(cms.getByRole('status')).toContainText('Vælg billeder i modul 5');
    await choose(part(5, 'Del 2'), 'Billede 2');
    refuse = 'unavailable_image';
    await cms.getByRole('button', { name: 'Gem modulkladde' }).click();
    await expect(cms.getByRole('status')).toContainText('MP4');
    refuse = '';
    await save();
    expect(state.draft.blocks.map(block => [block.kind, block.page ?? 'home'])).toEqual([
      ['announcement', 'home'], ['hero', 'home'], ['trust', 'home'], ['comparison', 'product'], ['included', 'product']]);
    expect(state.draft.blocks[1]).toMatchObject({ images: [{ assetId: cup }], videoAssetId: clip,
      action: { target: 'product', da: 'Se produktet', en: 'See the product' } });
    expect(state.draft.blocks[0].endsAt).toBe(await page.evaluate(() => new Date('2099-12-24T23:59').toISOString()));

    // The preview shows the sections in the order customers meet them.
    await expect(preview.locator('video')).toBeVisible();
    await expect(preview.getByRole('img', { name: 'Billede 2 en' })).toBeVisible();
    await expect(preview.locator('.room-module-page')).toHaveText(['Forsiden', 'Produktsiden']);
    await expect(preview.locator('[data-kind=announcement]')).toContainText('Ends in');

    // On a computer the preview stays beside the list and shows the module being edited.
    if (test.info().project.name === 'desktop') {
      await part(5, 'Del 2').getByLabel('Overskrift · English', { exact: true }).focus();
      await expect(preview.getByRole('heading', { name: 'Del 2 en' })).toBeInViewport();
    }

    await page.reload();
    await expect(preview.getByRole('heading', { name: 'Frisk hver morgen da' })).toBeVisible();
    await expect(cms.getByRole('button', { name: 'Gem modulkladde' })).toBeDisabled();
    await expect(module(1).getByLabel('Kampagnen slutter')).toHaveValue('2099-12-24T23:59');
    await expect(module(2).getByRole('button', { name: 'Billede 1', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(module(2).getByRole('button', { name: 'Ingen video', exact: true })).toHaveAttribute('aria-pressed', 'false');
    for (const width of ['wide', 'phone']) {
      await cms.getByLabel('Visning').selectOption(width);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      expect(await preview.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    }
    if (process.env.ROOM_SHOTS) await page.screenshot({ path: process.env.ROOM_SHOTS + '/' + test.info().project.name + '.png', fullPage: true });
  } finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
});

test('Room CMS explains why picture sections wait when nothing is approved', async ({ page }) => {
  const server = await serve();
  try {
    await page.route('**/api/cms/room/*', route => {
      const op = new URL(route.request().url()).pathname.split('/').at(-1);
      return route.fulfill({ json: op === 'open' ? { context: { catalogueVersion }, canEdit: true, canPublish: true, record: { catalogueVersion, fields: [fixtureField] } }
        : op === 'room-media-list' ? { assets: [] } : { version: null, draft: null, publishedRevision: null, canRollback: false } });
    });
    await page.goto('http://127.0.0.1:' + server.address().port + '/cms/');
    const cms = page.getByRole('region', { name: 'Indholdsmoduler' });
    await expect(cms.getByText('når der er godkendte billeder')).toBeVisible();
    await expect(cms.getByRole('button', { name: 'Tilføj stort banner' })).toBeDisabled();
    await expect(cms.getByRole('button', { name: 'Tilføj billede og tekst' })).toBeDisabled();
    await expect(cms.getByRole('button', { name: 'Tilføj billedgalleri' })).toBeDisabled();
    await expect(cms.getByRole('button', { name: 'Tilføj det følger med' })).toBeDisabled();
    await expect(cms.getByRole('button', { name: 'Tilføj tryghedsrække' })).toBeEnabled();
  } finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
});

test('Room CMS says when a file cannot be fetched and shows it after the next try', async ({ page }) => {
  const [picture, clip] = ['a', 'b'].map(letter => 'ast_' + letter.repeat(64));
  const clipBytes = await readFile(new URL('../fixtures/room-clip.mp4', import.meta.url));
  const server = await serve();
  let down = true;
  try {
    await page.clock.install();
    await page.route('**/api/cms/room/*', route => {
      const op = new URL(route.request().url()).pathname.split('/').at(-1);
      if (op === 'room-media-preview') {
        if (down) return route.fulfill({ status: 503, json: { error: { code: 'platform_unavailable' } } });
        return route.request().postDataJSON().assetId === clip ? route.fulfill({ contentType: 'video/mp4', body: clipBytes })
          : route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"/>' });
      }
      return route.fulfill({ json: op === 'open' ? { context: { catalogueVersion }, canEdit: true, canPublish: true, record: { catalogueVersion, fields: [fixtureField] } }
        : op === 'room-media-list' ? { assets: [{ assetId: picture, type: 'image/svg+xml' }, { assetId: clip, type: 'video/mp4' }] }
          : { version: null, draft: null, publishedRevision: null, canRollback: false } });
    });
    await page.goto('http://127.0.0.1:' + server.address().port + '/cms/');
    const cms = page.getByRole('region', { name: 'Indholdsmoduler' });
    const hero = cms.locator('[data-module-preview] .room-content-hero');
    await expect(cms.getByRole('button', { name: 'Tilføj billede og tekst' })).toBeEnabled();
    await expect(cms.getByRole('button', { name: 'Tilføj billedgalleri' })).toBeDisabled();
    const heading = cms.locator('[data-module-list]').getByLabel('Overskrift · Dansk', { exact: true });
    await cms.getByRole('button', { name: 'Tilføj stort banner' }).click();
    await cms.getByRole('button', { name: 'Video 1', exact: true }).click();
    await expect(hero.getByText('Filen kunne ikke hentes')).toBeVisible();
    // The message stays while the owner types, instead of turning into an empty player.
    await heading.fill('Første');
    await expect(hero.getByText('Første')).toBeVisible();
    await expect(hero.getByText('Filen kunne ikke hentes')).toBeVisible();
    await expect(hero.locator('video')).toHaveCount(0);
    down = false;
    await page.clock.fastForward(6000);
    await heading.fill('Anden');
    await expect.poll(() => hero.locator('video').evaluate(video => video.videoWidth)).toBeGreaterThan(0);
    await expect(hero.getByText('Filen kunne ikke hentes')).toHaveCount(0);
  } finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
});


test('Room CMS renews an expired session while saving a module draft', async ({ page }) => {
  let state = { version: null, draft: null, publishedRevision: null, canRollback: false };
  let draftCalls = 0;
  let refreshCalls = 0;
  const server = await serve();
  try {
    await page.route('**/auth/room-cms/refresh', route => {
      refreshCalls++;
      return route.fulfill({ status: 204 });
    });
    await page.route('**/api/cms/room/*', route => {
      const op = new URL(route.request().url()).pathname.split('/').at(-1);
      if (op === 'open') return route.fulfill({ json: { context: { catalogueVersion }, canEdit: true, canPublish: true,
        record: { catalogueVersion, fields: [fixtureField] } } });
      if (op === 'room-modules-read') return route.fulfill({ json: state });
      if (op === 'room-modules-draft') {
        draftCalls++;
        if (draftCalls === 1) return route.fulfill({ status: 401, json: { error: { code: 'sign_in_required' } } });
        const body = route.request().postDataJSON();
        state = { ...state, version: randomUUID(), draft: { revision: randomUUID(), blocks: body.blocks } };
        return route.fulfill({ json: state });
      }
      return route.fulfill({ status: 404, json: {} });
    });
    await page.goto('http://127.0.0.1:' + server.address().port + '/cms/');
    const cms = page.getByRole('region', { name: 'Indholdsmoduler' });
    await cms.getByRole('button', { name: 'Tilføj tekstsektion' }).click();
    await cms.getByLabel('Overskrift · Dansk', { exact: true }).fill('En enkel morgen');
    await cms.getByLabel('Tekst · Dansk', { exact: true }).fill('Vores morgenrutine begynder her.');
    await cms.getByLabel('Sprog').selectOption('en');
    await cms.getByLabel('Overskrift · English', { exact: true }).fill('A simple morning');
    await cms.getByLabel('Tekst · English', { exact: true }).fill('Our morning routine starts here.');
    await cms.getByRole('button', { name: 'Gem modulkladde' }).click();
    await expect(cms.getByRole('status')).toContainText('Modulkladden er gemt. Butikken er uændret.');
    await cms.getByLabel('Sprog').selectOption('da');
    await expect(cms.getByLabel('Overskrift · Dansk', { exact: true })).toHaveValue('En enkel morgen');
    expect(draftCalls).toBe(2);
    expect(refreshCalls).toBe(1);
    expect(state.draft.blocks[0].da.heading).toBe('En enkel morgen');
  } finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
});

test('Room CMS preserves a module draft when session renewal is refused', async ({ page }) => {
  let state = { version: null, draft: null, publishedRevision: null, canRollback: false };
  let refuse = true;
  let draftCalls = 0;
  let refreshCalls = 0;
  const server = await serve();
  try {
    await page.route('**/auth/room-cms/refresh', route => {
      refreshCalls++;
      return route.fulfill({ status: 403 });
    });
    await page.route('**/api/cms/room/*', route => {
      const op = new URL(route.request().url()).pathname.split('/').at(-1);
      if (op === 'open') return route.fulfill({ json: { context: { catalogueVersion }, canEdit: true, canPublish: true,
        record: { catalogueVersion, fields: [fixtureField] } } });
      if (op === 'room-modules-read') return route.fulfill({ json: state });
      if (op === 'room-modules-draft') {
        draftCalls++;
        if (refuse) return route.fulfill({ status: 401, json: { error: { code: 'sign_in_required' } } });
        const body = route.request().postDataJSON();
        state = { ...state, version: randomUUID(), draft: { revision: randomUUID(), blocks: body.blocks } };
        return route.fulfill({ json: state });
      }
      return route.fulfill({ status: 404, json: {} });
    });
    await page.goto('http://127.0.0.1:' + server.address().port + '/cms/');
    const cms = page.getByRole('region', { name: 'Indholdsmoduler' });
    await cms.getByRole('button', { name: 'Tilføj tekstsektion' }).click();
    await cms.getByLabel('Overskrift · Dansk', { exact: true }).fill('Teksten bliver bevaret');
    await cms.getByLabel('Tekst · Dansk', { exact: true }).fill('Også efter en afvist fornyelse.');
    await cms.getByLabel('Sprog').selectOption('en');
    await cms.getByLabel('Overskrift · English', { exact: true }).fill('The text is preserved');
    await cms.getByLabel('Tekst · English', { exact: true }).fill('Also after a refused renewal.');
    const save = cms.getByRole('button', { name: 'Gem modulkladde' });
    await save.click();
    await expect(cms.getByRole('status')).toContainText('Ændringen kunne ikke gennemføres. Din kladde står stadig på skærmen.');
    await cms.getByLabel('Sprog').selectOption('da');
    await expect(cms.getByLabel('Overskrift · Dansk', { exact: true })).toHaveValue('Teksten bliver bevaret');
    await expect(save).toBeEnabled();
    expect(draftCalls).toBe(1);
    expect(refreshCalls).toBe(1);

    refuse = false;
    await save.click();
    await expect(cms.getByRole('status')).toContainText('Modulkladden er gemt. Butikken er uændret.');
    await cms.getByLabel('Sprog').selectOption('da');
    await expect(cms.getByLabel('Overskrift · Dansk', { exact: true })).toHaveValue('Teksten bliver bevaret');
    expect(draftCalls).toBe(2);
    expect(refreshCalls).toBe(1);
  } finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
});

test('owner creates image sections, reorders the gallery by keyboard and reopens both translations', async ({page}) => {
  const ids = ['a','b','c'].map(x => 'ast_' + x.repeat(64));
  let draft = null;
  const server = await serve();
  try {
    await page.route('**/api/cms/room/*', route => {
      const op = new URL(route.request().url()).pathname.split('/').at(-1);
      const input = route.request().postDataJSON();
      if (op === 'open') return route.fulfill({json:{context:{catalogueVersion}, canEdit:true, canPublish:true,
        record:{catalogueVersion, fields:[fixtureField]}}});
      if (op === 'room-media-list') return route.fulfill({json:{assets:ids.map(assetId => ({assetId,type:'image/svg+xml'}))}});
      if (op === 'room-media-preview') return route.fulfill({contentType:'image/svg+xml',
        body:'<svg xmlns="http://www.w3.org/2000/svg" width="100" height="50"><circle cx="25" cy="25" r="20"/></svg>'});
      if (op === 'room-modules-draft') {
        expect(validRoomBlocks(input.blocks)).toBe(true);
        draft = {revision:randomUUID(), blocks:input.blocks};
      } else expect(op).toBe('room-modules-read');
      return route.fulfill({json:{draft,version:draft ? randomUUID() : null, publishedRevision:null,canRollback:false}});
    });
    await page.goto('http://127.0.0.1:' + server.address().port + '/cms/');
    const cms = page.getByRole('region',{name:'Indholdsmoduler'});
    const click = name => cms.getByRole('button',{name,exact:true}).click();
    await click('Tilføj billede og tekst');
    await click('Tilføj billedgalleri');
    const sections = cms.locator('[data-module-list] > fieldset');
    const gallery = sections.nth(1);
    const choose = (row, n) => row.getByRole('button',{name:'Billede ' + n,exact:true}).click();
    const rows = gallery.locator('fieldset');
    await choose(sections.first(),1);
    await choose(rows.first(),1);
    await choose(rows.last(),1);
    await click('Gem modulkladde');
    await expect(cms.getByRole('status')).toContainText('Vælg forskellige billeder');
    expect(draft).toBeNull();
    await choose(rows.last(),2);
    await click('Tilføj billede');
    await expect(rows).toHaveCount(3);
    await click('Fjern billede 3');
    for (const language of ['da','en']) {
      await cms.getByLabel('Sprog').selectOption(language);
      for (const section of await sections.all()) {
        await section.getByLabel(/^Overskrift ·/).fill(language + ' Titel');
        await section.getByLabel(/^Tekst ·/).fill(language + ' Brødtekst');
      }
      for (const [i, field] of (await cms.getByLabel(/^Beskriv billedet/).all()).entries())
        await field.fill(language + ' motiv ' + i);
    }
    await gallery.getByRole('button',{name:'Flyt billede 2 op'}).press('Enter');
    await expect(rows.first().getByLabel(/^Beskriv billedet/)).toBeFocused();
    await click('Gem modulkladde');
    await expect(cms.getByRole('status')).toContainText('Butikken er uændret');
    expect(draft.blocks.map(block => block.kind)).toEqual(['imageText','gallery']);
    expect(draft.blocks[1].images[0]).toEqual({assetId:ids[1],alt:{da:'da motiv 2',en:'en motiv 2'}});
    await page.reload();
    const preview = cms.locator('[data-module-preview]');
    await expect(preview.locator('.room-content-gallery img').first()).toHaveAttribute('alt','da motiv 2');
    await expect(preview.locator('.room-content-imageText img')).toHaveAttribute('alt','da motiv 0');
    await expect(cms.getByRole('button',{name:'Gem modulkladde'})).toBeDisabled();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  } finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
});
