import { once } from 'node:events';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

const files = new Map([
  ['/cms/assets/_astro/section-templates.js', ['section-templates.js', 'text/javascript']],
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

test('Room CMS inserts bilingual modules, changes order, and saves without publishing', async ({ page }) => {
  let state = { version: null, draft: null, publishedRevision: null, canRollback: false };
  let releaseCalls = 0;
  const server = createServer(async (req, res) => {
    const file = files.get(req.url);
    if (file) {
      res.writeHead(200, { 'content-type': file[1], 'content-security-policy': "default-src 'self'; form-action 'none'" });
      res.end(await readFile(new URL('../../cms/room-browser/' + file[0], import.meta.url)));
    } else if (fonts.has(req.url)) {
      res.writeHead(200, {'content-type':'font/woff2'});
      res.end(await readFile(new URL('../../assets/fonts/' + fonts.get(req.url), import.meta.url)));
    } else res.writeHead(404).end();
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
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
    await expect(cms.getByRole('status')).toContainText('udgivet på forsiden');
    expect(releaseCalls).toBe(1);
    await cms.getByRole('button',{name:'Fortryd moduludgivelsen'}).click();
    await page.getByRole('dialog').getByRole('button',{name:'Bekræft',exact:true}).click();
    await expect(cms.getByRole('status')).toContainText('Din kladde er uændret');
    await expect(preview.getByText('Vis Mint')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  } finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
});
