import { once } from 'node:events';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { validRoomBlocks } from '../../cms/room-browser/room-contract.js';
import { roomShopOrigin } from '../../cms/platform-cms.mjs';

const files = new Map([
  ['/cms/assets/_astro/section-templates.js', ['section-templates.js', 'text/javascript']],
  ['/cms/assets/_astro/room-contract.js', ['room-contract.js', 'text/javascript']],
  ['/cms/assets/_astro/room-rich-text.js', ['room-rich-text.js', 'text/javascript']],
  ['/cms/', ['index.html', 'text/html']],
  ['/cms/assets/_astro/room-editor.css', ['room-editor.css', 'text/css']],
  ['/cms/assets/_astro/room-editor.js', ['room-editor.js', 'text/javascript']],
  ['/cms/assets/_astro/room-modules.js', ['room-modules.js', 'text/javascript']],
  ['/cms/assets/_astro/room-visual.js', ['room-visual.js', 'text/javascript']],
  ['/cms/assets/_astro/site-preview.js', ['site-preview.js', 'text/javascript']],
  ['/cms/assets/_astro/shop-frame.js', ['shop-frame.js', 'text/javascript']],
  ['/cms/assets/_astro/open-backoffice.js', ['open-backoffice.js', 'text/javascript']],
  ['/cms/assets/_astro/room-product.js', ['room-product.js', 'text/javascript']],
  ['/cms/assets/_astro/source-sans-3-variable.woff2', ['source-sans-3-variable.woff2', 'font/woff2']],
  ...['mango-pudding-poster', 'green-blender-jump-poster', 'tour-base', 'tour-cup', 'tour-ring'].map(name =>
    ['/cms/assets/_astro/the-room-' + name + '.webp', ['the-room-' + name + '.webp', 'image/webp']]),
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
      res.writeHead(200, { 'content-type': file[1], 'content-security-policy': "default-src 'self'; img-src 'self' blob:; media-src blob:; frame-src " + roomShopOrigin() + "; form-action 'none'" });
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

test('Room CMS shows formatting on a focused heading and saves italic as a document', async ({ page }) => {
  let state = { version: null, draft: null, publishedRevision: null, canRollback: false };
  const server = await serve();
  try {
    await page.route('**/api/cms/room/*', async route => {
      const op = new URL(route.request().url()).pathname.split('/').at(-1);
      const body = route.request().postDataJSON();
      if (op === 'open') return route.fulfill({ json: {context: {catalogueVersion}, canEdit: true, canPublish: true,
        record: {catalogueVersion, fields: [fixtureField]} } });
      if (op === 'room-modules-read') return route.fulfill({ json: {...state, supportsV7: true} });
      if (op === 'room-modules-draft') {
        expect(body.includesV7).toBe(true);
        state = {...state, version: randomUUID(), draft: {revision: randomUUID(), blocks: body.blocks}};
        return route.fulfill({ json: {...state, supportsV7: true} });
      }
      return route.fulfill({status: 404});
    });
    await page.goto('http://127.0.0.1:' + server.address().port + '/cms/');
    const cms = page.getByRole('region', {name:'Indholdsmoduler'});
    await expect(cms.getByRole('toolbar', {name:'Tekstformatering'})).toHaveCount(0);
    await cms.getByRole('button', {name:'Tilføj tekstsektion'}).click();
    const heading = cms.getByLabel('Overskrift · Dansk', {exact:true});
    await heading.fill('En enkel morgen');
    await expect(cms.getByRole('toolbar', {name:'Tekstformatering'})).toBeVisible();
    await expect(cms.getByRole('button', {name:'Fed'})).toHaveCount(0);
    await cms.getByRole('button', {name:'Kursiv'}).click();
    await expect(cms.locator('[data-module-preview] em')).toHaveText('En enkel morgen');
    await cms.getByLabel('Tekst · Dansk', {exact:true}).fill('Vores morgenrutine begynder her.');
    await cms.getByLabel('Sprog').selectOption('en');
    await cms.getByLabel('Overskrift · English', {exact:true}).fill('A simple morning');
    await cms.getByLabel('Tekst · English', {exact:true}).fill('Our morning routine starts here.');
    await cms.getByRole('button', {name:'Gem modulkladde'}).click();
    await expect(cms.getByRole('status')).toContainText('Butikken er uændret');
    expect(state.draft.blocks[0].da.heading).toEqual({type:'doc', content:[{type:'paragraph', content:[{type:'text', text:'En enkel morgen', marks:[{type:'italic'}]}]}]});
    expect(typeof state.draft.blocks[0].da.body).toBe('string');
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

async function visualEditor(page, canEdit = true, extra = [], withLabels = false, profile) {
  const ids = ['a', 'b'].map(char => 'ast_' + char.repeat(64));
  const lead = {id: 'cms_a6d8pmjn', label: 'Indledning', kind: 'plain', maxLength: 240,
    defaults: {da: {text: 'Lidt plads'}, en: {text: 'A little room'}}};
  const story = {id: randomUUID(), kind: 'imageText', da: {heading: 'En rolig morgen', body: 'En kort pause.'},
    en: {heading: 'A quiet morning', body: 'A short break.'}, images: [{assetId: ids[0], alt: {da: 'Glas', en: 'Glass'}}]};
  const faq = {id: randomUUID(), kind: 'faq', page: 'product', da: {heading: 'Hvor?', body: 'Her.'},
    en: {heading: 'Where?', body: 'Here.'}};
  const steps = {id: randomUUID(), kind: 'steps', page: 'product',
    da: {items: [{heading: 'Ét', text: 'Start'}, {heading: 'To', text: 'Stop'}]},
    en: {items: [{heading: 'One', text: 'Start'}, {heading: 'Two', text: 'Stop'}]}};
  let state = {supportsLabels: withLabels, ...(profile ? {supportsV5: true} : {}), version: randomUUID(), draft: {revision: randomUUID(), blocks: [story, faq, steps, ...extra]}, publishedRevision: null, canRollback: false};
  const writes = [];
  await page.route('**/api/cms/room/*', async route => {
    const operation = route.request().url().split('/').at(-1);
    const input = route.request().postDataJSON();
    if (operation === 'open') return route.fulfill({json: {context: {catalogueVersion}, canEdit, canPublish: withLabels && canEdit, canReviewLocales: false,
      record: {catalogueVersion, fields: [fixtureField, lead], version: randomUUID()}}});
    if (operation === 'room-media-list') return route.fulfill({json: {assets: ids.map(assetId => ({assetId, type: 'image/svg+xml'}))}});
    if (operation === 'room-media-preview') return route.fulfill({contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="50"><circle cx="25" cy="25" r="20"/></svg>'});
    if (operation === 'room-modules-read') return route.fulfill({json: state});
    if (profile && operation === 'room-site-preview') return route.fulfill({json: {profile, articles: [], products: {da: [], en: []}, promotion: null}});
    if (operation === 'room-product-preview') return route.fulfill({json: {name: 'Create Blender', priceMinor: 39900,
      available: 2, description: input.locale === 'da' ? 'Lille blender' : 'Small blender', shopOrigin: roomShopOrigin(),
      images: [{key:'a'.repeat(64), alt:'Mint', source:'media'}, {key:'b'.repeat(64), alt:'Berry', source:'media'}]}});
    if (operation === 'room-product-picture') return route.fulfill({contentType:'image/webp',
      body:await readFile(new URL('../../cms/room-browser/the-room-tour-base.webp', import.meta.url))});
    writes.push({operation, input});
    if (operation === 'draft') return route.fulfill({json: {version: randomUUID(), revision: randomUUID()}});
    if (operation === 'room-modules-draft') {
      expect(input.expectedVersion).toBe(state.version);
      expect(validRoomBlocks(input.blocks)).toBe(true);
      state = {...state, version: randomUUID(), draft: {revision: randomUUID(), blocks: input.blocks, labels: input.labels}};
      return route.fulfill({json: state});
    }
    if (withLabels && operation === 'room-modules-publish') {
      expect(input.revision).toBe(state.draft.revision);
      state = {...state, version: randomUUID(), publishedRevision: input.revision, canRollback: true};
      return route.fulfill({json: state});
    }
    return route.fulfill({status: 403});
  });
  const server = await serve();
  return {server, writes, ids, url: 'http://127.0.0.1:' + server.address().port + '/cms/'};
}

test('Room visual editor changes the right language and page inline without publishing', async ({page}) => {
  const {server, url, writes} = await visualEditor(page);
  try {
    await page.goto(url);
    await expect(page.getByRole('button', {name: 'Gem kladden'})).toBeEnabled();
    await expect(page.locator('#room-locale-review')).toBeHidden();
    await expect(page.locator('#cms-publish')).toBeHidden();
    await expect(page.locator('[data-module-publish]')).toBeHidden();
    await page.getByRole('link', {name: 'Redigér på siden'}).click();
    const hero = page.locator('#cms-preview');
    const heading = hero.getByRole('textbox', {name: 'Overskrift'});
    await expect(heading).toHaveValue('Den eksisterende hero');
    await expect(heading).toHaveAttribute('maxlength', '100');
    await heading.fill('Fortryd mig');
    await heading.press('Escape');
    await expect(heading).toHaveValue('Den eksisterende hero');
    await heading.fill('En lille blender');
    await hero.getByRole('textbox', {name: 'Indledning'}).fill('En ny start');
    await page.getByRole('button', {name: 'Gem kladden'}).click();
    await expect(page.locator('#cms-status')).toContainText('Gemt.');
    expect(writes[0].input.content.da.fields[fixtureField.id].text).toBe('En lille blender');
    expect(writes[0].input.content.en.fields[fixtureField.id].text).toBe('Existing hero');
    expect(writes[0].input.content.da.fields.cms_a6d8pmjn.text).toBe('En ny start');
    const canvas = page.locator('[data-module-preview]');
    await canvas.getByRole('textbox', {name: 'Overskrift'}).fill('En sen morgen');
    await page.getByLabel('Vælg side').selectOption('product');
    await page.getByLabel('Vælg sprog').selectOption('en');
    await expect(hero).toBeHidden();
    await expect(canvas.locator('.room-content-imageText')).toHaveCount(0);
    await expect(page).toHaveURL(url + '#butik/product/en');
    const answer = canvas.getByRole('textbox', {name: 'Svar'});
    await answer.fill('On the shelf.');
    await canvas.getByRole('textbox', {name: 'Tekst'}).nth(1).fill('Finish');
    await page.getByLabel('Vælg bredde').selectOption('phone');
    expect(await canvas.evaluate(element => element.clientWidth <= 390 && element.scrollWidth <= element.clientWidth)).toBe(true);
    await page.goBack();
    await expect(answer).toHaveValue('Her.');
    await page.goForward();
    await expect(answer).toHaveValue('On the shelf.');
    expect(writes.map(item => item.operation)).toEqual(['draft']);
    await page.getByRole('button', {name: 'Gem modulkladde'}).click();
    await expect(page.locator('[data-module-status]')).toContainText('gemt');
    expect(writes.map(item => item.operation)).toEqual(['draft', 'room-modules-draft']);
    const [story, faq, steps] = writes[1].input.blocks;
    expect(story.da.heading).toBe('En sen morgen');
    expect(story.en.heading).toBe('A quiet morning');
    expect(faq.en.body).toBe('On the shelf.');
    expect(steps.en.items.map(item => item.text)).toEqual(['Start', 'Finish']);
    expect(steps.da.items[1].text).toBe('Stop');
    await page.reload();
    await expect(answer).toHaveValue('On the shelf.');
    await page.getByRole('link', {name: 'Tilbage til felterne'}).click();
    await expect(page.locator('[data-module-list]').getByLabel('Svar · English')).toHaveValue('On the shelf.');
  } finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
});

test('Room visual editor swaps approved pictures, keeps descriptions and respects cancel', async ({page}) => {
  const {server, url, writes, ids} = await visualEditor(page);
  try {
    await page.goto(url + '#butik/home/da');
    const canvas = page.locator('[data-module-preview]');
    const photo = canvas.getByRole('button', {name: 'Skift billede'});
    const dialog = page.getByRole('dialog');
    await photo.click();
    await dialog.getByRole('button', {name: 'Billede 2'}).click();
    await dialog.getByLabel('Dansk').fill('Skal ikke gemmes');
    await dialog.getByRole('button', {name: 'Annuller'}).click();
    await expect(photo.locator('img')).toHaveAttribute('alt', 'Glas');
    await expect(page.locator('[data-module-save]')).toBeDisabled();
    await photo.click();
    await dialog.getByRole('button', {name: 'Billede 2'}).click();
    await dialog.getByLabel('Dansk').fill('Skål');
    await dialog.getByLabel('English').fill('Bowl');
    await dialog.getByRole('button', {name: 'Brug billedet'}).click();
    await expect(photo.locator('img')).toHaveAttribute('alt', 'Skål');
    expect(writes).toEqual([]);
    await page.locator('[data-module-save]').click();
    await expect(page.locator('[data-module-status]')).toContainText('gemt');
    expect(writes[0].input.blocks[0].images).toEqual([{assetId: ids[1], alt: {da: 'Skål', en: 'Bowl'}}]);
    await page.getByLabel('Vælg sprog').selectOption('en');
    await expect(photo.locator('img')).toHaveAttribute('alt', 'Bowl');
    await page.reload();
    await expect(page.locator('#cms-preview').getByRole('textbox', {name: 'Overskrift'})).toHaveValue('Existing hero');
    await expect(page.locator('#cms-preview .hero:visible')).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  } finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
});

// Two sections on the front page with the product page's sections between them, and a campaign bar.
const movableSections = () => [
  {id: randomUUID(), kind: 'announcement', da: {heading: 'Åbent hus', body: ''}, en: {heading: 'Open house', body: ''}},
  {id: randomUUID(), kind: 'callout', da: {heading: 'Godt at vide', body: 'Koppen er på 400 ml.'},
    en: {heading: 'Good to know', body: 'The cup holds 400 ml.'}},
];

test('owner moves a section on the page and only that page changes its order', async ({page}) => {
  const {server, url, writes} = await visualEditor(page, true, movableSections());
  try {
    await page.goto(url + '#butik/home/da');
    const canvas = page.locator('[data-module-preview]');
    const sections = canvas.locator('.shop-section');
    const status = page.locator('[data-module-status]');
    const save = page.locator('[data-module-save]');
    await expect(sections).toHaveCount(2);
    await expect(sections.first()).toHaveAccessibleName('1 af 2 · Billede og tekst');
    // The campaign bar is always on top in the shop, so it has nowhere to go.
    await expect(canvas.locator('.room-content-announcement')).toBeVisible();
    await expect(canvas.locator('.shop-section .room-content-announcement')).toHaveCount(0);
    await expect(canvas.getByRole('button', {name: 'Flyt sektion 1 op'})).toBeDisabled();
    await expect(canvas.getByRole('button', {name: 'Flyt sektion 2 ned'})).toBeDisabled();
    await canvas.getByRole('textbox', {name: 'Tekst'}).last().fill('Koppen kan komme i opvaskeren.');

    await canvas.getByRole('button', {name: 'Flyt sektion 2 op'}).click();
    await expect(sections.first()).toHaveAccessibleName('1 af 2 · Fremhævet boks');
    await expect(sections.first().getByRole('textbox', {name: 'Tekst'})).toHaveValue('Koppen kan komme i opvaskeren.');
    await expect(canvas.getByRole('button', {name: 'Flyt sektion 1 ned'})).toBeFocused();
    await expect(status).toHaveText('Fremhævet boks er flyttet til plads 1 af 2. Sektionerne er ikke gemt endnu.');
    expect(writes).toEqual([]);

    await page.getByLabel('Vælg sprog').selectOption('en');
    await expect(sections.first().getByRole('textbox', {name: 'Overskrift'})).toHaveValue('Good to know');
    await save.click();
    await expect(status).toContainText('Butikken er uændret');
    expect(writes.map(item => item.operation)).toEqual(['room-modules-draft']);
    // The product page's two sections keep their places between them.
    expect(writes[0].input.blocks.map(block => block.kind)).toEqual(['callout', 'faq', 'steps', 'announcement', 'imageText']);
    await page.reload();
    await expect(sections.first()).toHaveAccessibleName('1 af 2 · Fremhævet boks');
    await expect(save).toBeDisabled();

    await page.getByLabel('Vælg side').selectOption('product');
    await expect(sections.first()).toHaveAccessibleName('1 af 2 · Spørgsmål og svar');
    await canvas.getByRole('button', {name: 'Flyt sektion 1 ned'}).press('Enter');
    await expect(canvas.locator('.shop-section > .room-content-steps')).toHaveCount(1);
    await expect(sections.last()).toHaveAccessibleName('2 af 2 · Spørgsmål og svar');
    await expect(save).toBeEnabled();
    await canvas.getByRole('button', {name: 'Flyt sektion 2 op'}).press('Enter');
    // Back where it was, so there is nothing to save.
    await expect(save).toBeDisabled();
    await expect(status).toHaveText('Spørgsmål og svar er flyttet til plads 1 af 2.');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  } finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
});

test('owner drags a section to its new place and Escape leaves it alone', async ({page, hasTouch}) => {
  const {server, url, writes} = await visualEditor(page, true, movableSections());
  try {
    await page.goto(url + '#butik/home/da');
    const sections = page.locator('[data-module-preview] .shop-section');
    const names = () => sections.evaluateAll(all => all.map(section => section.getAttribute('aria-label').split(' · ')[1]));
    const before = ['Billede og tekst', 'Fremhævet boks'], after = ['Fremhævet boks', 'Billede og tekst'];
    const touch = hasTouch && await page.context().newCDPSession(page);
    const finger = (type, point) => touch.send('Input.dispatchTouchEvent', {type, touchPoints: point ? [point] : []});
    const press = async point => { if (touch) await finger('touchStart', point); else { await page.mouse.move(point.x, point.y); await page.mouse.down(); } };
    const move = async point => { if (touch) await finger('touchMove', point); else await page.mouse.move(point.x, point.y, {steps: 4}); };
    const release = () => touch ? finger('touchEnd') : page.mouse.up();
    const center = async locator => {
      const box = await locator.boundingBox();
      return {x: box.x + box.width / 2, y: box.y + box.height / 2};
    };
    const grab = async () => {
      await sections.last().locator('.shop-move').evaluate(bar => bar.scrollIntoView({block: 'center'}));
      const from = await center(sections.last().locator('.shop-grip'));
      await press(from);
      // Dragged past the picture section, which can be taller than a phone: the page scrolls along.
      await move({x: from.x, y: from.y - 40});
      await move({x: from.x, y: 60});
      await expect(sections.first()).toHaveAttribute('data-drop-before', '');
      await expect(sections.last()).toHaveAttribute('data-dragging', 'true');
      await expect(page.locator('.shop-drop-note')).toHaveText('Fremhævet boks · plads 1 af 2');
    };
    await expect.poll(names).toEqual(before);
    await grab();
    // Another finger that is cancelled does not let go of the section.
    await page.evaluate(() => window.dispatchEvent(new PointerEvent('pointercancel', {pointerId: 9999})));
    await expect(sections.last()).toHaveAttribute('data-dragging', 'true');
    await page.keyboard.press('Escape');
    await release();
    await expect(page.locator('[data-drop-before], [data-drop-after], [data-dragging], .shop-drop-note')).toHaveCount(0);
    expect(await names()).toEqual(before);
    await expect(page.locator('[data-module-save]')).toBeDisabled();

    // Another page opens while a section is held, so there is no place left to drop it.
    await grab();
    await page.evaluate(() => { location.hash = 'butik/product/da'; });
    await expect(sections.first()).toHaveAccessibleName('1 af 2 · Spørgsmål og svar');
    await release();
    await expect(page.locator('.shop-drop-note')).toHaveCount(0);
    await expect(page.locator('[data-module-save]')).toBeDisabled();
    await page.evaluate(() => { location.hash = 'butik/home/da'; });
    await expect.poll(names).toEqual(before);

    await grab();
    await release();
    await expect.poll(names).toEqual(after);
    await expect(page.locator('[data-module-status]')).toContainText('plads 1 af 2');
    await expect(page.locator('.shop-drop-note')).toHaveCount(0);
    // The moved section is in view, clear of the bar that stays at the top.
    const bar = await sections.first().locator('.shop-move').boundingBox();
    const top = await page.locator('#room-view').boundingBox();
    expect(bar.y).toBeGreaterThanOrEqual(top.y + top.height);
    expect(bar.y + bar.height).toBeLessThan(page.viewportSize().height);
    expect(writes).toEqual([]);

    if (touch) {
      // A finger on the text of the bar scrolls the page and moves nothing.
      const text = await center(sections.last().locator('.shop-move > span').last());
      await press(text);
      await move({x: text.x, y: text.y - 30});
      await expect(page.locator('[data-dragging]')).toHaveCount(0);
      await release();
      expect(await names()).toEqual(after);
    }
  } finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
});

test('a section that is alone on its page has nothing to move', async ({page}) => {
  const {server, url} = await visualEditor(page);
  try {
    await page.goto(url + '#butik/home/da');
    await expect(page.locator('[data-module-preview] .room-content-imageText')).toBeVisible();
    await expect(page.locator('.shop-move')).toHaveCount(0);
  } finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
});

test('a visual editing address grants no edit or publish capability', async ({page}) => {
  const {server, url, writes} = await visualEditor(page, false);
  try {
    await page.goto(url + '#butik/home/da');
    await expect(page.locator('[data-module-preview] .room-content-imageText')).toBeVisible();
    await expect(page.getByRole('link', {name: 'Redigér på siden'})).toHaveCount(0);
    await expect(page.locator('#cms-preview textarea, [data-module-preview] :is(button,textarea)')).toHaveCount(0);
    await expect(page.locator('#cms-save')).toBeDisabled();
    await expect(page.locator('[data-module-publish]')).toBeHidden();
    expect(writes).toEqual([]);
  } finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
});

test('Room visual editing ties nested copy to its own block and rejects markup before a write', async ({page}) => {
  const {blocks} = JSON.parse(await readFile(new URL('../fixtures/room-modules-v3.json', import.meta.url), 'utf8'));
  const {server, url, writes} = await visualEditor(page, true, blocks);
  try {
    await page.goto(url + '#butik/product/en');
    const canvas = page.locator('[data-module-preview]');
    const value = canvas.locator('.room-content-comparison td textarea').nth(1);
    await value.fill('<img src=x>');
    await expect(canvas.locator('table img')).toHaveCount(0);
    await page.locator('[data-module-save]').click();
    await expect(page.locator('[data-module-status]')).toContainText('Brug almindelig tekst');
    expect(writes).toEqual([]);
    await value.fill('Another feature');
    await canvas.locator('.room-content-included li textarea').first().fill('First piece');
    await canvas.locator('.room-content-announcement u textarea').fill('See the range');
    await page.getByLabel('Vælg side').selectOption('home');
    await canvas.locator('.room-content-trust li textarea').last().fill('Help is available');
    await page.locator('[data-module-save]').click();
    await expect(page.locator('[data-module-status]')).toContainText('gemt');
    const saved = writes[0].input.blocks.slice(3);
    const expected = structuredClone(blocks);
    expected[0].action.en = 'See the range';
    expected[2].items.at(-1).en.body = 'Help is available';
    expected[3].rows[0].en.theirs = 'Another feature';
    expected[4].items[0].en.heading = 'First piece';
    expected[0].endsAt = new Date(expected[0].endsAt).toISOString();
    expect(saved).toEqual(expected);
  } finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
});

test('Room visual editing preserves the insertion point and the section when changing width', async ({page}) => {
  const {server, url, writes} = await visualEditor(page);
  try {
    await page.goto(url);
    const title = page.getByRole('heading', {level: 1});
    await expect(title).toHaveAccessibleName('Redigér forsiden');
    // Simulate a source without an explicit length limit. Existing limits must still be copied.
    await page.locator('#cms-fields [data-field="cms_a6d8pmjn"][lang="da"]').evaluate(field => field.removeAttribute('maxlength'));
    await page.getByRole('link', {name: 'Redigér på siden'}).click();
    await expect(title).toHaveAccessibleName('Privat kladde');
    const hero = page.locator('#cms-preview');
    await expect(hero.getByRole('textbox', {name: 'Indledning'})).toHaveJSProperty('maxLength', -1);
    const headline = hero.getByRole('textbox', {name: 'Overskrift'});
    await headline.focus();
    await page.locator('#cms-fields [data-field="cms_2b3zvb6f"][lang="en"]').evaluate(field => {
      field.value = 'Changed in the form';
      field.dispatchEvent(new Event('input'));
    });
    await expect(headline).toBeFocused();
    await expect(hero.locator('[data-preview="headline"][data-locale="en"]')).toHaveText('Changed in the form');
    const heading = page.locator('.room-content-imageText h3 textarea');
    await heading.fill('En morgen');
    await heading.evaluate(field => field.setSelectionRange(3, 3));
    await page.keyboard.insertText('ny\nfin ');
    await expect(heading).toHaveValue('En ny fin morgen');
    expect(await heading.evaluate(field => field.selectionStart)).toBe(10);
    await page.keyboard.insertText('lys ');
    await expect(heading).toHaveValue('En ny fin lys morgen');
    await page.evaluate(() => window.scrollTo(0, 180));
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    await page.getByLabel('Vælg bredde').selectOption('phone');
    await expect(page.locator('[data-module-preview]')).toHaveAttribute('data-width', 'phone');
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    await page.getByRole('link', {name: 'Tilbage til felterne'}).click();
    await expect(title).toHaveAccessibleName('Redigér forsiden');
    await expect(page.locator('body:is([data-shop], [data-language], [data-width])')).toHaveCount(0);
    expect(writes).toEqual([]);
  } finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
});

for (const width of [390, 1440]) test(`Room visual link labels share a private draft and an explicit review at ${width}px`, async ({page}) => {
  const {server, url, writes} = await visualEditor(page, true, [], true);
  try {
    await page.setViewportSize({width, height: 860});
    await page.goto(url + '#butik/home/da');
    const menu = page.getByRole('textbox', {name:'Menu · Produkter', exact:true});
    const contact = page.getByRole('textbox', {name:'Sidefod · Kontakt', exact:true});
    const save = page.locator('[data-module-save]');
    const publish = page.locator('[data-module-publish]');
    await expect(menu).toHaveValue('Produkter');
    await expect(page.locator('.shop-links .shop-text:visible')).toHaveCount(5);
    await menu.fill('Fortryd');
    await menu.press('Escape');
    await expect(menu).toHaveValue('Produkter');
    await expect(save).toBeDisabled();
    await menu.fill('Alle varer');
    await page.getByLabel('Vælg side').selectOption('product');
    await expect(menu).toHaveValue('Alle varer');
    await contact.fill('<b>');
    await save.click();
    await expect(page.locator('[data-module-status]')).toContainText('Sidefod · Kontakt');
    expect(writes).toEqual([]);
    await contact.fill('Skriv til os');
    await page.getByLabel('Vælg side').selectOption('links');
    await expect(page.locator('#cms-draft')).toBeHidden();
    await expect(page.locator('[data-module-preview]')).toBeHidden();
    await page.getByLabel('Vælg sprog').selectOption('en');
    await expect(page).toHaveURL(url + '#butik/links/en');
    await expect(menu).toHaveValue('Products');
    await expect(contact).toHaveValue('Contact');
    await contact.fill('Write to us');
    await expect(publish).toBeDisabled();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await save.click();
    await expect(page.locator('[data-module-status]')).toContainText('Butikken er uændret');
    expect(writes.map(item => item.operation)).toEqual(['room-modules-draft']);
    const {blocks, labels} = writes[0].input;
    expect(blocks.map(item => item.kind)).toEqual(['imageText', 'faq', 'steps']);
    expect(labels.da).toEqual({menuProducts:'Alle varer', menuUniverse:'Inspiration', footerProducts:'Blenderen',
      footerArticles:'Artikler og gode idéer', footerContact:'Skriv til os'});
    expect(labels.en.footerContact).toBe('Write to us');
    await page.reload();
    await expect(contact).toHaveValue('Write to us');
    await publish.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('Alle varer');
    await expect(dialog).toContainText('Write to us');
    await dialog.getByText('Annuller').click();
    expect(writes).toHaveLength(1);
    await publish.click();
    await dialog.getByRole('button', {name:'Bekræft', exact:true}).click();
    await expect(page.locator('[data-module-status]')).toContainText('udgivet');
    expect(writes[1].input).toMatchObject({confirmed:true, includesLabels:true});
    await page.goBack();
    await expect(contact).toHaveValue('Skriv til os');
  } finally { server.close(); }
});

test('Room visual link labels survive a stale draft and never appear on an unsupported installation', async ({page}) => {
  const {server, url, writes} = await visualEditor(page, true, [], true);
  try {
    await page.route('**/api/cms/room/room-modules-draft', route => route.fulfill({status:409, json:{error:{code:'stale_version'}}}));
    await page.goto(url + '#butik/links/da');
    const link = page.getByRole('textbox', {name:'Menu · Univers', exact:true});
    await link.fill('Gode idéer');
    await page.locator('[data-module-save]').click();
    await expect(page.locator('[data-module-status]')).toContainText('nyere version');
    await expect(link).toBeEnabled();
    await expect(link).toHaveValue('Gode idéer');
    for (const flags of [{supportsLabels:false}, {}]) {
      await page.route('**/api/cms/room/room-modules-read', route =>
        route.fulfill({json:{version:null,draft:null,...flags}}), {times:1});
      await page.reload();
      await expect(page.locator('#room-modules')).toBeVisible();
      await expect(page.locator('[data-module-status]')).toContainText('ikke tilgængelige');
      await expect(link).toHaveCount(0);
      await expect(page.locator('[data-module-publish]')).toBeHidden();
    }
    expect(writes).toEqual([]);
  } finally { server.close(); }
});

test('Room section-only edits keep the old projection and the field list shares the visual draft', async ({page}) => {
  const {server, url, writes} = await visualEditor(page, true, [], true);
  try {
    await page.goto(url + '#butik/home/da');
    await page.locator('[data-module-preview]').getByRole('textbox', {name:'Overskrift'}).fill('En ny dag');
    await page.locator('[data-links-save]').click();
    await expect(page.locator('[data-module-status]')).toContainText('Butikken er uændret');
    expect(writes[0].input).not.toHaveProperty('labels');
    await page.getByRole('link', {name:'Tilbage til felterne'}).click();
    const fields = page.locator('[data-link-fields]');
    await fields.locator('summary').click();
    await fields.getByRole('group', {name:'English'}).getByLabel('Sidefod · Kontakt').fill('Talk to us');
    await page.getByRole('link', {name:'Redigér på siden'}).click();
    await page.getByLabel('Vælg sprog').selectOption('en');
    const contact = page.getByRole('textbox', {name:'Sidefod · Kontakt', exact:true});
    await expect(contact).toHaveValue('Talk to us');
    await page.locator('[data-module-save]').click();
    await expect(page.locator('[data-module-status]')).toContainText('Sektioner og links er gemt');
    expect(writes[1].input.labels.en.footerContact).toBe('Talk to us');
    expect(writes[1].input.blocks[0].da.heading).toBe('En ny dag');
    // This shop has no product groups, so it neither shows nor sends any.
    for (const {input} of writes) expect(input).not.toHaveProperty('groups');
    await page.locator('[data-shop-page]').selectOption('links');
    await expect(page.locator('[data-shop-page] option:checked')).toHaveText('Menu og sidefod');
    await expect(page.locator('#shop-menu')).toBeVisible();
    await expect(page.locator('#shop-groups')).toBeHidden();
  } finally { server.close(); }
});

test('Room link fields stay locked across language switches during a save', async ({page}) => {
  const {server, url} = await visualEditor(page, true, [], true);
  let release;
  const wait = new Promise(resolve => { release = resolve; });
  try {
    await page.route('**/api/cms/room/room-modules-draft', async route => {
      await wait;
      await route.fallback();
    });
    await page.goto(url + '#butik/links/da');
    const link = page.getByRole('textbox', {name:'Menu · Univers', exact:true});
    await link.fill('Gode idéer');
    await page.locator('[data-module-save]').click();
    await expect(link).toBeDisabled();
    await page.getByLabel('Vælg sprog').selectOption('en');
    await expect(link).toHaveValue('Inspiration');
    await expect(link).toBeDisabled();
    release();
    await expect(link).toBeEnabled();
    await expect(page.locator('[data-module-status]')).toContainText('Butikken er uændret');
  } finally { release(); server.close(); }
});

test('Room sections stay visible but locked when this server cannot preserve saved link labels', async ({page}) => {
  const {server, url, writes} = await visualEditor(page, true, [], true);
  try {
    const copy = {menuProducts:'Products', menuUniverse:'Ideas', footerProducts:'Blenders', footerArticles:'Recipes', footerContact:'Contact'};
    const story = {heading:'A saved heading',body:'A saved paragraph'};
    const draft = {revision:randomUUID(), labels:{da:copy,en:copy}, blocks:[{id:randomUUID(),kind:'story',da:story,en:story}]};
    await page.route('**/api/cms/room/room-modules-read', route =>
      route.fulfill({json:{supportsLabels:false,version:randomUUID(),draft}}));
    await page.goto(url + '#butik/home/da');
    const heading = page.locator('[data-module-preview]').getByRole('textbox',{name:'Overskrift'});
    await expect(heading).toHaveValue(story.heading);
    await expect(heading).toBeDisabled();
    await expect(page.locator('[data-module-status]')).toContainText('kun læses');
    await expect(page.locator('[data-module-save]')).toBeDisabled();
    await expect(page.locator('[data-module-publish]')).toBeHidden();
    await expect(page.locator('[data-module-rollback]')).toBeHidden();
    expect(writes).toEqual([]);
  } finally { server.close(); }
});

test('Room preserves the text and requires a reload after an inconsistent successful save', async ({page}) => {
  const {server, url} = await visualEditor(page, true, [], true);
  try {
    const writes = [];
    await page.route('**/api/cms/room/room-modules-draft', route => {
      const {blocks,labels} = route.request().postDataJSON();
      const replies = [undefined, {da:labels.da}, {...labels,da:{...labels.da,menuUniverse:'Andet'}}];
      const draft = {revision:randomUUID(),blocks,labels:replies[writes.length]};
      writes.push(draft);
      return route.fulfill({json:{supportsLabels:true,version:randomUUID(),draft}});
    });
    for (let n = 1; n <= 3; n++) {
      await page.goto(url + '#butik/links/da');
      const link = page.getByRole('textbox',{name:'Menu · Univers',exact:true});
      await link.fill('Nye idéer');
      await page.locator('[data-module-save]').click();
      await expect(page.locator('[data-module-status]')).toContainText('kan være gemt');
      await expect(link).toHaveValue('Nye idéer');
      await expect(page.locator('[data-module-save]')).toBeDisabled();
      await expect(page.locator('[data-module-publish]')).toBeHidden();
      await expect(page.locator('[data-module-rollback]')).toBeHidden();
      expect(writes).toHaveLength(n);
      await page.reload();
    }
  } finally { server.close(); }
});

test('the product canvas keeps the shop around editable rows and inserts a bilingual image section', async ({page}) => {
  const {server, url, writes, ids} = await visualEditor(page, true, [], true);
  try {
    await page.goto(url + '#butik/product/da');
    const canvas = page.locator('[data-module-preview]');
    await expect(canvas.locator('.shop-product h2')).toHaveText('Create Blender');
    await expect(canvas.locator('.shop-cover img')).toHaveAttribute('alt', 'Mint');
    const thumbs = canvas.locator('.shop-thumbs');
    await expect(thumbs).toBeVisible();
    await thumbs.getByRole('button', {name: 'Berry'}).click();
    await expect(canvas.locator('.shop-cover img')).toHaveAttribute('alt', 'Berry');
    await page.getByLabel('Vælg bredde').selectOption('phone');
    await expect(canvas.locator('.shop-move').first()).toHaveCSS('gap', '4px');
    await page.getByLabel('Vælg bredde').selectOption('wide');
    expect(writes).toHaveLength(0);
    await expect(canvas.locator('.shop-fixed :is(textarea,input,.shop-move)')).toHaveCount(0);
    await expect(canvas.locator('.shop-fixed:has(.shop-film) + .shop-section')).toContainText('Spørgsmål og svar');
    await expect(canvas.locator('.shop-section + .shop-fixed h2')).toHaveText('Se blenderen i brug');
    await expect(canvas.locator('.shop-clips img')).toHaveCount(2);
    await page.getByLabel('Gå til sektion').selectOption({index:2});
    const steps = canvas.locator('.room-content-steps');
    await canvas.getByRole('button',{name:'Tilføj trin', exact:true}).click();
    await steps.getByRole('button',{name:'Flyt trin 2 op'}).click();
    await steps.getByRole('button',{name:'Fjern trin 2'}).click();
    await expect(steps.locator('h3 textarea').first()).toHaveValue('To');
    await page.locator('[data-insert]').click();
    const modal = page.getByRole('dialog');
    await expect(modal.getByRole('button', {name:'Tilføj kompakt knap'})).toHaveCount(0);
    await modal.getByRole('button',{name:'Tilføj billede og tekst'}).click();
    const photo = canvas.locator('.room-content-imageText');
    await photo.getByLabel('Overskrift').fill('Servering');
    await photo.getByLabel('Tekst').fill('Brug et glas.');
    await photo.getByRole('button',{name:'Skift billede'}).click();
    await modal.getByRole('button',{name:'Billede 2'}).click();
    await modal.getByLabel('Dansk').fill('Et glas');
    await modal.getByLabel('English').fill('A glass');
    await modal.getByRole('button',{name:'Brug billedet'}).click();
    await page.locator('[data-module-save]').click();
    await expect(page.locator('[data-module-status]')).toContainText('dansk og engelsk');
    expect(writes).toEqual([]);
    await page.getByLabel('Vælg sprog').selectOption('en');
    await photo.getByLabel('Overskrift').fill('Serving');
    await photo.getByLabel('Tekst').fill('Use a glass.');
    await page.locator('[data-clean]').click();
    await expect(canvas.locator('textarea,.shop-row,.shop-move,.shop-picture')).toHaveCount(0);
    await expect(photo.locator('img')).toHaveAttribute('alt','A glass');
    await expect(photo).toContainText('Serving');
    await page.locator('[data-clean]').click();
    await page.locator('[data-module-save]').click();
    await expect(page.locator('[data-module-status]')).toContainText('gemt');
    expect(writes.map(item => item.operation)).toEqual(['room-modules-draft']);
    const [home, faq, saved, image] = writes[0].input.blocks;
    expect(home.page).toBeUndefined();
    expect(faq.kind).toBe('faq');
    expect(saved.da.items.map(item => item.heading)).toEqual(['To', 'Nyt trin']);
    expect(saved.en.items.map(item => item.heading)).toEqual(['Two', 'New step']);
    expect(image).toMatchObject({page:'product',kind:'imageText',da:{heading:'Servering'},en:{heading:'Serving'},
      images:[{assetId:ids[1],alt:{da:'Et glas',en:'A glass'}}]});
    await page.reload();
    await expect(photo.locator('img')).toHaveAttribute('alt','A glass');
    page.once('dialog', dialog => dialog.accept());
    await canvas.getByRole('button',{name:'Fjern billede og tekst 3'}).click();
    await expect(photo).toHaveCount(0);
    expect(writes).toHaveLength(1);
  } finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
});

test('the visual gallery moves whole pictures and keeps the minimum when the shop is unavailable', async ({page}) => {
  const {server, url, writes, ids} = await visualEditor(page);
  try {
    await page.route('**/room-product-preview', route => route.fulfill({status:503}));
    await page.goto(url + '#butik/product/da');
    await expect(page.getByText('Varen kunne ikke hentes.',{exact:false})).toBeVisible();
    await page.locator('[data-insert]').click();
    await page.getByRole('button',{name:'Tilføj billedgalleri'}).click();
    const gallery = page.locator('[data-module-preview] .room-content-gallery');
    await gallery.getByLabel('Overskrift').fill('Tilbehør');
    await gallery.getByLabel('Tekst').fill('To billeder.');
    for (const [i, da, en] of [[0,'Kop','Cup'],[1,'Låg','Lid']]) {
      await gallery.locator('.shop-picture').nth(i).click();
      const dialog = page.getByRole('dialog');
      await dialog.getByRole('button',{name:'Billede ' + (i + 1)}).click();
      await dialog.getByLabel('Dansk').fill(da);
      await dialog.getByLabel('English').fill(en);
      await dialog.getByRole('button',{name:'Brug billedet'}).click();
    }
    await expect(gallery.getByRole('button',{name:'Fjern billede 1'})).toBeDisabled();
    await gallery.getByRole('button',{name:'Flyt billede 2 op'}).press('Enter');
    await page.getByLabel('Vælg sprog').selectOption('en');
    await expect(gallery.locator('img').first()).toHaveAttribute('alt','Lid');
    await gallery.getByLabel('Overskrift').fill('Accessories');
    await gallery.getByLabel('Tekst').fill('Two pictures.');
    await page.locator('[data-module-save]').click();
    await expect(page.locator('[data-module-status]')).toContainText('gemt');
    expect(writes[0].input.blocks.at(-1).images.map(image => image.assetId)).toEqual(ids.toReversed());
    expect(await gallery.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
  } finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
});

test('visual item tools preserve icons, the two sides of a comparison and included pictures', async ({page}) => {
  const {blocks} = JSON.parse(await readFile(new URL('../fixtures/room-modules-v3.json', import.meta.url), 'utf8'));
  const {server, url, writes} = await visualEditor(page, true, blocks);
  try {
    await page.goto(url + '#butik/home/da');
    const canvas = page.locator('[data-module-preview]');
    const click = name => canvas.getByRole('button',{name, exact:true}).click();
    await click('Tilføj løfte');
    await click('Fjern løfte 3');
    await canvas.locator('.room-content-trust li').last().getByLabel('Ikon').selectOption('support');
    await click('Flyt løfte 2 op');
    await page.getByLabel('Vælg side').selectOption('product');
    await click('Tilføj række');
    await click('Fjern række 3');
    await click('Flyt række 1 ned');
    await click('Tilføj del');
    await click('Fjern del 3');
    await click('Flyt del 2 op');
    await page.getByLabel('Vælg sprog').selectOption('en');
    await expect(canvas.locator('.room-content-comparison td textarea').first()).toHaveValue('Second feature');
    await expect(canvas.locator('.room-content-included img').first()).toHaveAttribute('alt', blocks[4].items[1].image.alt.en);
    await page.locator('[data-module-save]').click();
    await expect(page.locator('[data-module-status]')).toContainText('gemt');
    const [, , trust, comparison, included] = writes[0].input.blocks.slice(3);
    expect(trust.items).toEqual([{...blocks[2].items[1],icon:'support'}, blocks[2].items[0]]);
    expect(comparison.rows).toEqual(blocks[3].rows.toReversed());
    expect(included.items).toEqual(blocks[4].items.toReversed());
    expect(await canvas.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
  } finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
});

test('site profile drives one editor for every page and stores only changed slots', async ({page}) => {
  const {server, url, writes} = await visualEditor(page, true, [], true);
  const card = (preset, title) => ({image:{preset, alt:{da:title, en:title}},
    da:{heading:title, body:'Tekst'}, en:{heading:title+' EN', body:'Text'}});
  const grid = {id:randomUUID(), page:'home', slot:'gallery', kind:'pictureGrid',
    da:{heading:'',body:''}, en:{heading:'',body:''}, items:[card('one','Første'), card('two','Andet')]};
  const item = {id:randomUUID(), page:'tour', slot:'scene-1', kind:'story',
    da:{heading:'Første trin', body:'Start her'}, en:{heading:'First step', body:'Begin here'}};
  const profile = {version:1,site:'the-room',brand:'Eksempelbutik',featuredSku:'A1',locales:['da','en'],shopOrigin: roomShopOrigin(),
    theme:{ink:'#153721', muted:'#255537', edge:'#cccccc', action:'#154461',mint:'#ccddee',surface:'#fbfbfb'},
    presets:{pesto:true,berries:true,one:true,two:true}, defaults:[grid,item],
    productVideos:[{preset:'pesto',da:'Lav pesto',en:'Make pesto'}],
    pages:Object.entries({home:['hero','grid','latest'], products:['catalogue'], product:['product'],
      universe:['articles'], article:['article'], club:['membership'], tour:['scenes'], about:['seller'],newsletter:['signup']})
      .map(([id,parts])=>({id,title:'Vis '+id,sections:[...parts,'modules'],standalone:['about','newsletter'].includes(id)}))};
  const articles=[1,2,3,4,5].map(i=>({title:'Opskrift '+i,slug:'test-'+i,intro:'Oversigt',locale:'da'}));
  await page.route('**/api/cms/room/*',async route=>{
    const op=route.request().url().split('/').at(-1);
    if(op==='room-site-preview') return route.fulfill({json:{profile,articles,
      products:{da:[{name:'Produkt',priceMinor:8000,featured:true,image:{source:'media',key:'a'.repeat(64),alt:'Foto'}}],en:[]},promotion:{da:'Vinterkampagne',en:'Winter sale'}}});
    if(op==='room-product-picture') {
      expect(Object.keys(route.request().postDataJSON()).sort()).toEqual(['context','document','key','source']);
    }
    if(op==='room-product-preview' && route.request().postDataJSON().useProfile) return route.fulfill({json:{
      name:'Eksempelvare',priceMinor:8000,available:2,images:[], shopOrigin: roomShopOrigin(),
      articles:[{title:'Opskrift',intro:'Bær',image:{preset:'berries',alt:'Jordbær'}}],
    }});
    if(op==='room-site-picture')return route.fulfill({contentType:'image/webp',
      body:await readFile(new URL('../../cms/room-browser/the-room-tour-base.webp',import.meta.url))});
    if(op==='room-article-preview')return route.fulfill({json:{paragraphs:[{text:'Indhold '+route.request().postDataJSON().slug, items:[]}]}});
    if(op==='room-modules-read')return route.fulfill({json:{supportsLabels:true,supportsV5:true,
      version:null,draft:{revision:randomUUID(),blocks:writes.at(-1)?.input.blocks??[]}}});
    if(op==='room-modules-draft'){
      const input=route.request().postDataJSON();
      writes.push({input,operation:op});
      return route.fulfill({json:{supportsLabels:true,supportsV5:true,version:randomUUID(),draft:{revision:randomUUID(),blocks:input.blocks}}});
    }
    return route.fallback();
  });
  const canvas=page.locator('[data-module-preview]');
  const change=async id=>{await page.locator('[data-shop-page]').selectOption(id);await expect(page.locator('body')).toHaveAttribute('data-shop',id);};
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  try {
    await page.goto(url+'#butik/universe/da');
    await expect(canvas.locator('.site-articles article')).toHaveCount(5);
    await expect(canvas.locator('#shop-menu strong')).toHaveText('Eksempelbutik');
    await expect(page.locator('#site-overview nav a')).toHaveCount(9);
    await expect(page.locator('#site-overview a[href="#butik/home/da"]')).toContainText('2 billedfelter');
    await expect(page.locator('#site-overview a[href="#butik/newsletter/da"]')).toContainText('Slået fra');
    await expect(page.locator('[data-module-save]')).toBeDisabled();
    await change('home');
    await expect(canvas.locator('.site-latest article')).toHaveCount(4);
    await expect(canvas.locator('.site-campaign + #shop-menu + .site-hero')).toBeVisible();
    await expect(canvas.locator('.room-content-pictureGrid img').first()).toHaveAttribute('alt','Første');
    await canvas.getByRole('button',{name:'Flyt billedfelt 2 op'}).click();
    await canvas.locator('.room-content-pictureGrid li').first().locator('h4 textarea').fill('Nyt først');
    await canvas.getByRole('button',{name:'Fjern billedfelt 2'}).click();
    await canvas.getByRole('button',{name:'Tilføj billedfelt'}).click();
    const last=canvas.locator('.room-content-pictureGrid li').last();
    await last.locator('h4 textarea').fill('Nyt kort');
    await last.locator('.shop-picture').click();
    await page.locator('[data-picture-options] button').last().click();
    await page.locator('#shop-picture input[lang=da]').fill('Et billede');
    await page.locator('#shop-picture input[lang=en]').fill('A picture');
    await page.locator('[data-picture-use]').click();
    await page.locator('[data-shop-language]').selectOption('en');
    await last.locator('h4 textarea').fill('New card');
    await page.locator('[data-shop-language]').selectOption('da');
    await change('article');
    await canvas.getByRole('combobox',{name:'Vis artikel'}).selectOption('test-2');
    await expect(canvas).toContainText('Indhold test-2');
    await page.route(roomShopOrigin() + '/?cms-preview*', route => route.fulfill({contentType:'text/html', body:`
      <body><script>
        onmessage = event => {
          document.body.textContent = event.data.blocks[0].kind;
          parent.postMessage('room-rendered',event.origin);
        };
        parent.postMessage('room-ready','*');
      </script></body>`}));
    await page.locator('[data-clean]').click();
    await expect(canvas.locator('iframe')).toHaveAttribute('src',roomShopOrigin()+'/?cms-preview#article/da/test-2');
    await expect(canvas.frameLocator('iframe').locator('body')).toHaveText('pictureGrid');
    // Keep the article chooser in the clean frame, and keep the same selection when returning to field editing.
    const previewArticle = canvas.getByRole('combobox',{name:'Vis artikel'});
    await expect(previewArticle).toHaveValue('test-2');
    await previewArticle.selectOption('test-1');
    await expect(canvas.locator('iframe')).toHaveAttribute('src',roomShopOrigin()+'/?cms-preview#article/da/test-1');
    await expect(canvas.frameLocator('iframe').locator('body')).toHaveText('pictureGrid');
    await page.locator('[data-clean]').click();
    await expect(canvas.getByRole('combobox',{name:'Vis artikel'})).toHaveValue('test-1');
    await expect(canvas).toContainText('Indhold test-1');
    for (const id of ['club','about','newsletter','product','tour','products']){
      await change(id);
      const standalone = id === 'about' || id === 'newsletter';
      for (const region of ['#shop-menu', '#shop-footer']) await expect(page.locator(region)).toBeVisible({visible:!standalone});
      if (id === 'product') {
        await expect(canvas.locator('.shop-product')).toContainText('Eksempelvare');
        await expect(canvas.getByRole('link', {name:'Åbn produktsiden ↗'})).toHaveAttribute('href', roomShopOrigin() + '/produkter/a1');
        await expect(canvas.locator('.shop-clips h3')).toHaveText(['Lav pesto']);
        await expect(canvas.locator('.shop-clips img')).toHaveAttribute('src', /^blob:/);
        await expect(canvas.locator('.shop-articles img[alt="Jordbær"]')).toHaveAttribute('src', /^blob:/);
        await expect(canvas.locator('.shop-clips :is(button,textarea,video,iframe)')).toHaveCount(0);
        await page.locator('[data-shop-language]').selectOption('en');
        await expect(canvas.locator('.shop-clips h3')).toHaveText(['Make pesto']);
      }
      if (id === 'newsletter' || id === 'product') {
        await page.locator('[data-insert]').click();
        const choices = page.locator('#shop-add');
        await expect(choices.locator('[data-kind=cta]')).toBeVisible({visible:standalone});
        await expect(choices.locator('[data-kind=announcement]')).toBeVisible({visible:!standalone});
        await choices.locator('[data-close-add]').click();
      }
      await expect(page.locator('#cms-draft')).toBeHidden();
      expect(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
    await page.locator('[data-insert]').click();
    const picker = page.locator('#shop-add');
    await expect(picker.locator('.shop-add-card:not([hidden])')).toHaveCount(14);
    await expect(picker.locator('[data-kind=story]')).toHaveClass(/quiet/);
    await expect(picker.locator('[data-kind=story] iframe')).toHaveAttribute('src', roomShopOrigin() + '/?cms-preview#section/story/en/her-nordic/ivory');
    await expect(picker.locator('[data-kind=story]')).toHaveAccessibleName('Tilføj tekstsektion');
    await picker.locator('[data-close-add]').click();
    await expect(picker).toBeHidden();
    await expect(page.locator('[data-kind=story] iframe')).not.toHaveAttribute('src');
    await page.locator('[data-insert]').click();
    await expect(picker.locator('[data-kind=story] iframe')).toHaveAttribute('src', roomShopOrigin() + '/?cms-preview#section/story/en/her-nordic/ivory');
    await picker.locator('[data-kind=story]').focus();
    await page.keyboard.press('ArrowRight');
    await expect(picker.locator('[data-kind=faq]')).toBeFocused();
    await page.locator('#shop-add [data-kind=story]').click();
    for(const lang of ['da','en']){
      await page.locator('[data-shop-language]').selectOption(lang);
      await canvas.locator('.room-content-story h3 textarea').fill('Liste '+lang);
      await canvas.locator('.room-content-story p textarea').fill('Intro '+lang);
    }
    await page.locator('[data-module-save]').click();
    await expect(page.locator('[data-module-save]')).toBeDisabled();
    expect(writes).toHaveLength(1);
    const input=writes[0].input;
    expect(input.includesV5).toBe(true);
    expect(validRoomBlocks(input.blocks)).toBe(true);
    expect(input.blocks.map(b=>b.page??'home')).toEqual(['home','products']);
    expect(input.blocks[0].items.map(i=>i.da.heading)).toEqual(['Nyt først','Nyt kort']);
    expect(input.blocks[0].items[1].image.preset).toBe('two');
    await page.reload();
    await expect(canvas.locator('.room-content-story h3 textarea')).toHaveValue('Liste en');
    await change('home');
    await expect(last.locator('h4 textarea')).toHaveValue('New card');
    await canvas.getByRole('button',{name:'Fjern billedfelt 2'}).click();
    await canvas.getByRole('button',{name:'Fjern billedfelt 1'}).click();
    await page.locator('[data-module-save]').click();
    await expect.poll(()=>writes.length).toBe(2);
    expect(writes[1].input.blocks.find(block=>block.slot==='gallery').items).toEqual([]);
    await page.reload();
    await expect(canvas.getByRole('button',{name:'Tilføj billedfelt'})).toBeVisible();
    await expect(canvas.locator('.room-content-pictureGrid li')).toHaveCount(0);
    await change('product');
    await page.locator('[data-insert]').click();
    await page.locator('#shop-add [data-kind=faq]').click();
    await expect(canvas.locator('.shop-product, .shop-clips, .shop-film, .room-content-faq, .shop-articles'))
      .toHaveClass(['shop-product', 'shop-clips', 'shop-film', /room-content-faq/, 'shop-articles']);
    profile.productVideos = [];
    await page.reload();
    await expect(canvas.locator('.shop-articles')).toBeVisible();
    await expect(canvas.locator('.shop-clips')).toHaveCount(0);
    expect(errors).toEqual([]);
  } finally {server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});

test('staff write on the shop’s real page, keep it through an unfinished section and can open it again', async ({page, hasTouch}) => {
  const {server, url, writes} = await visualEditor(page, true, [], true);
  const slot = {id:randomUUID(), page:'home', slot:'offer', kind:'story', da:{heading:'Butikkens egen', body:'Tekst'}, en:{heading:'The shop’s own', body:'Text'}};
  const profile = {version:1,site:'the-room',brand:'Eksempelbutik',featuredSku:'A1',locales:['da','en'],shopOrigin:roomShopOrigin(),
    theme:{ink:'#153721', muted:'#255537', edge:'#cccccc', action:'#154461',mint:'#ccddee',surface:'#fbfbfb'}, presets:{}, defaults:[slot], productVideos:[],
    pages:[{id:'home',title:'Forside',sections:['hero','grid','modules'],standalone:false},{id:'product',title:'Produktside',sections:['product','modules'],standalone:false}]};
  await page.route('**/api/cms/room/room-site-preview', route => route.fulfill({json:{profile,articles:[],products:{da:[],en:[]},promotion:null}}));
  await page.route('**/api/cms/room/room-modules-read', route => route.fulfill({json:{supportsLabels:true,supportsV5:true,
    version:null,draft:{revision:randomUUID(),blocks:[]},publishedRevision:null,canRollback:false}}));
  // Stands in for the shop's page: it answers as Shoppy's room-draft-frame.tsx does, and `say` is what staff do on it.
  let refuseFirst = true;
  await page.route(roomShopOrigin() + '/?cms-preview*', route => {
    const refused = refuseFirst;
    refuseFirst = false;
    return route.fulfill({contentType:'text/html', body:`<body><h1></h1><script>
      const answer = message => parent.postMessage(message, '*');
      let draft,lastRejected;
      window.say = intent => answer({type:'room-edit-intent', route:draft.route, version:draft.version, ...intent});
      window.lateRefusal = () => answer('room-invalid');
      onmessage = event => {
        if (event.data.type === 'room-edit-show') { document.body.dataset.shown = event.data.block; return; }
        if (${refused} || JSON.stringify(event.data).includes('<')){lastRejected={type:'room-edit-rejected',route:event.data.route,version:event.data.version};return answer(lastRejected);}
        if(lastRejected)answer(lastRejected); // a delayed repeat arrives while the new version is still in flight
        draft = event.data;
        document.querySelector('h1').textContent = draft.headline;
        document.body.dataset.draft = JSON.stringify({...draft, media:Object.keys(draft.media)});
        answer({type:'room-edit-rendered', route:draft.route, version:draft.version});
      };
      answer('room-ready');
    </script></body>`});
  });
  const press = target => hasTouch ? target.tap() : target.click();
  const live = page.locator('#shop-live'), simple = page.locator('#shop-simple'), real = page.locator('#room-real-edit');
  const shop = page.frameLocator('#shop-live iframe'), note = page.locator('.shop-stage-note');
  const drawn = async () => JSON.parse(await shop.locator('body').getAttribute('data-draft'));
  const say = intent => page.frames().find(frame => frame.url().startsWith(roomShopOrigin())).evaluate(sent => window.say(sent), intent);
  const headline = page.locator('[data-field="cms_2b3zvb6f"][data-locale="da"]');
  try {
    await page.goto(url + '#butik/home/da');
    await press(real);
    // The shop refused the draft. The simple editor has the same draft, and the page can be opened again.
    await expect(simple).toContainText('Du kan prøve igen');
    await expect(live).toBeHidden();
    await press(real);
    await expect(shop.locator('h1')).toHaveText('Den eksisterende hero');
    await expect(simple).toBeHidden();
    await expect(note).toBeHidden();
    await page.frames().find(frame => frame.url().startsWith(roomShopOrigin())).evaluate(() => window.lateRefusal());
    // The shop knows its installed text, also while nobody has changed it.
    const before = await drawn();
    expect(before.slots.map(block => block.id)).toEqual([slot.id]);
    expect(before.blocks.some(block => block.id === slot.id)).toBe(false);
    expect(before.fields[slot.id + ' heading']).toMatchObject({value:'Butikkens egen', line:true});
    await say({action:'text', field:'hero headline', value:'Skrevet på siden'});
    await expect(headline).toHaveValue('Skrevet på siden');
    await expect(shop.locator('h1')).toHaveText('Skrevet på siden');

    // A section without words yet is part of the page at once.
    await press(page.getByRole('button', {name:'Tilføj sektion'}));
    await press(page.locator('#shop-add [data-kind=story]'));
    await expect.poll(async () => (await drawn()).blocks.length).toBe(before.blocks.length + 1);
    const added = (await drawn()).blocks.at(-1);
    expect(added.da).toEqual({heading:'', body:''});
    await expect(live).toBeVisible();
    await expect(shop.locator('body')).toHaveAttribute('data-shown', added.id);
    await say({action:'text', field:added.id + ' heading', value:'Ny sektion'});
    await expect.poll(async () => (await drawn()).blocks.at(-1).da.heading).toBe('Ny sektion');

    // What the shop cannot show is explained, and the page stays with what it had.
    await headline.evaluate(input => { input.value = 'a < b'; input.dispatchEvent(new Event('input')); });
    await expect(note).toContainText('viser den forrige kladde');
    await expect(shop.locator('h1')).toHaveText('Skrevet på siden');
    // A line break has no place in the shop's own texts, so it becomes a space there.
    await headline.evaluate(input => { input.value = 'To\nlinjer'; input.dispatchEvent(new Event('input')); });
    await expect(shop.locator('h1')).toHaveText('To linjer');
    await expect(note).toBeHidden();
    expect(writes).toEqual([]);
  } finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
});

test('staff change menu and footer labels on the links route of the shop’s real page', async ({page, hasTouch}) => {
  const profile = {version:1,site:'the-room',brand:'Eksempelbutik',featuredSku:'A1',locales:['da','en'],shopOrigin:roomShopOrigin(),
    theme:{ink:'#153721', muted:'#255537', edge:'#cccccc', action:'#154461',mint:'#ccddee',surface:'#fbfbfb'}, presets:{}, defaults:[], productVideos:[],
    pages:[{id:'home',title:'Forside',sections:['hero','modules'],standalone:false},{id:'product',title:'Produktside',sections:['product','modules'],standalone:false}]};
  // The campaign bar stands above every page of the shop, but it is no menu link.
  const campaign = {id:randomUUID(), kind:'announcement', da:{heading:'Fri fragt', body:''}, en:{heading:'Free delivery', body:''}};
  const {server, url, writes} = await visualEditor(page, true, [campaign], true, profile);
  let refuseFirst = true;
  await page.route(roomShopOrigin() + '/?cms-preview*', route => {
    const refused = refuseFirst;
    refuseFirst = false;
    return route.fulfill({contentType:'text/html', body:`<body><h1></h1><script>
    const answer = message => parent.postMessage(message, '*');
    let draft;
    window.say = intent => answer({type:'room-edit-intent', route:draft.route, version:draft.version, ...intent});
    onmessage = event => {
      if (event.data.type === 'room-edit-show') return;
      if (${refused} || JSON.stringify(event.data).includes('<')) {
        return answer({type:'room-edit-rejected', route:event.data.route, version:event.data.version});
      }
      draft = event.data;
      document.body.dataset.draft = JSON.stringify({route:draft.route, fields:draft.fields, sections:draft.sections, labels:draft.labels});
      answer({type:'room-edit-rendered', route:draft.route, version:draft.version});
    };
    answer('room-ready');
  </script></body>`});
  });
  const press = target => hasTouch ? target.tap() : target.click();
  const live = page.locator('#shop-live'), real = page.locator('#room-real-edit'), note = page.locator('.shop-stage-note');
  const drawn = async () => JSON.parse(await page.frameLocator('#shop-live iframe').locator('body').getAttribute('data-draft'));
  const say = intent => page.frames().find(frame => frame.url().startsWith(roomShopOrigin())).evaluate(sent => window.say(sent), intent);
  try {
    await page.goto(url + '#butik/links/da');
    await press(real);
    // The shop refused the draft. Staff are told, and can open the page again.
    await expect(page.locator('#shop-simple')).toBeVisible();
    await expect(page.locator('#shop-simple')).toContainText('Du kan prøve igen');
    await press(real);
    await expect(live).toBeVisible();
    // The front page's own text has its own save and publish. They have no place beside the links.
    await expect(page.locator('#cms-draft')).toBeHidden();
    await expect(page.locator('#shop-live iframe')).toHaveAttribute('src', roomShopOrigin() + '/?cms-preview#links/da');
    const before = await drawn();
    expect(before.route).toBe('links/da');
    expect(Object.keys(before.fields)).toEqual(['labels menuProducts','labels menuUniverse','labels footerProducts',
      'labels footerArticles','labels footerContact']);
    expect(before.sections).toEqual({});
    expect(before.fields['labels menuProducts']).toMatchObject({value:'Produkter',max:32,line:true});
    await say({action:'text', field:'labels menuProducts', value:'Alle varer'});
    await expect.poll(async () => (await drawn()).fields['labels menuProducts'].value).toBe('Alle varer');
    await say({action:'text', field:'labels footerTerms', value:'Låst'});
    await say({action:'text', field:campaign.id + ' heading', value:'Låst'});
    await say({action:'text', field:'labels menuProducts', value:'Denne menu tekst er alt for lang til feltet'});
    await say({action:'text', field:'labels footerContact', value:'Skriv <til> os'});
    await expect(note).toBeHidden();
    expect((await drawn()).fields['labels menuProducts'].value).toBe('Alle varer');
    expect((await drawn()).fields['labels footerContact'].value).toBe('Kontakt');
    await press(real);
    await expect(live).toBeHidden();
    // The simple editor has the same draft.
    await expect(page.getByRole('textbox', {name:'Menu · Produkter', exact:true})).toHaveValue('Alle varer');
    await page.locator('[data-module-save]').click();
    await expect(page.locator('[data-module-status]')).toContainText('Sektioner og links er gemt');
    expect(writes.map(item => item.operation)).toEqual(['room-modules-draft']);
    expect(writes[0].input.labels.da.menuProducts).toBe('Alle varer');
    expect(writes[0].input.labels.en.menuProducts).toBe('Products');
    expect(writes[0].input.blocks.find(block => block.id === campaign.id).da.heading).toBe('Fri fragt');
  } finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
});
