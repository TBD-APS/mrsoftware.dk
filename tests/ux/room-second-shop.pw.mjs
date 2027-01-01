import { once } from 'node:events';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { withRoomTextCms } from '../../cms/platform-cms.mjs';
import { roomShopPage } from '../../cms/room-shops.mjs';
import { roomDraftFrameSource } from '../../cms/room-browser/room-contract.js';
import { ownerAuthy, packageShop, secondCms, secondShop, settingsFor } from '../helpers/room-second-shop.mjs';

// The editor of a made-up second shop, in the browser and through the real gateway. Only the private CMS and the
// shop's public API are stand-ins, and the CMS stand-in refuses every word of English as the real one does.
const types = { js: 'text/javascript', css: 'text/css', woff2: 'font/woff2', webp: 'image/webp' };
async function open(page, hash = '', shop = secondShop) {
  const cms = secondCms(shop), refused = [], errors = [];
  const gateway = withRoomTextCms(() => new Response(null, { status: 404 }),
    { authy: ownerAuthy(shop), backendOrigin: settingsFor(shop).PLATFORM_CMS_PRIVATE_BACKEND, fetcher: cms.fetcher, shop });
  const server = createServer(async (request, response) => {
    const name = /^\/cms\/assets\/_astro\/([a-z0-9-]+\.(js|css|woff2|webp))$/.exec(request.url);
    const read = path => readFile(new URL('../../' + path, import.meta.url));
    try {
      const body = request.url === '/cms/' ? roomShopPage(await read('cms/room-browser/index.html').then(String), shop)
        : name && await read('cms/room-browser/' + name[1]).catch(() => read('assets/fonts/' + name[1]));
      if (!body) return response.writeHead(404).end();
      response.writeHead(200, { 'content-type': name ? types[name[2]] : 'text/html; charset=utf-8', 'content-security-policy':
        "default-src 'self'; img-src 'self' blob:; frame-src " + roomDraftFrameSource(shop.page.origin, shop.page) + "; form-action 'none'" }).end(body);
    } catch { response.writeHead(404).end(); }
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  await page.route('**/api/cms/room/*', async route => {
    const answer = await gateway(new Request(shop.cmsOrigin + new URL(route.request().url()).pathname, { method: 'POST',
      body: route.request().postData(), headers: { Origin: shop.cmsOrigin, 'X-Requested-With': 'MRSoftware',
        'Content-Type': 'application/json', Cookie: '__Host-room-cms=owner' } }), settingsFor(shop));
    if (!answer.ok) refused.push([route.request().url().split('/').at(-1), await answer.clone().text()]);
    await route.fulfill({ status: answer.status, contentType: answer.headers.get('content-type') ?? undefined, body: Buffer.from(await answer.arrayBuffer()) });
  });
  page.on('pageerror', error => errors.push(error.message));
  const url = 'http://127.0.0.1:' + server.address().port + '/cms/';
  await page.goto(url + hash);
  await expect(page.locator('#room-modules')).toBeVisible();
  return { cms, url, refused, async close() {
    expect(errors).toEqual([]);
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  } };
}
const fits = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

test('an editor orders the product groups, hides one and publishes them with the sections', async ({ page, hasTouch }) => {
  const editor = await open(page, '#butik/links/da');
  const press = target => hasTouch ? target.tap() : target.click();
  const groups = page.getByRole('region', { name: 'Produktgrupper' });
  const summary = groups.locator('[data-group-summary]'), status = page.locator('[data-module-status]');
  const row = name => groups.getByRole('group', { name: new RegExp('^\\d\\. ' + name + '$') });
  const save = page.getByRole('button', { name: 'Gem sektioner og menu' });
  const publish = page.getByRole('button', { name: 'Udgiv sektioner og menu' });
  try {
    await expect(page.locator('[data-shop-page] option:checked')).toHaveText('Menu, grupper og sidefod');
    // Before the first save the list is the shop's own, and there is nothing to save.
    await expect(summary).toHaveText('I menuen: Grooming, Hår, Wellness. På forsiden: Grooming, Hår, Wellness.');
    await expect(save).toBeDisabled();

    await press(groups.getByRole('button', { name: 'Flyt Hår op' }));
    await expect(groups.getByRole('button', { name: 'Flyt Hår ned' })).toBeFocused();
    await expect(groups.getByRole('button', { name: 'Flyt Hår op' })).toBeDisabled();
    await expect(status).toHaveText('Hår er flyttet til plads 1 af 3. Sektioner og menu er ikke gemt endnu.');
    await row('Wellness').getByLabel('Vis i menuen').uncheck();
    await row('Wellness').getByLabel('Vis på forsiden').uncheck();
    await row('Grooming').getByLabel('Vis på forsiden').uncheck();
    await row('Hår').getByLabel('Kort tekst').fill('Klip hjemme\nuden rod.');
    await row('Hår').getByLabel('Navn').fill('Hår og styling');
    await expect(row('Hår og styling').getByRole('button', { name: 'Flyt Hår og styling ned' })).toBeVisible();
    await expect(summary).toHaveText('I menuen: Hår og styling, Grooming. På forsiden: Hår og styling.');
    for (const target of await groups.locator('button, label:has([type=checkbox])').all())
      expect((await target.boundingBox()).height).toBeGreaterThanOrEqual(44);
    expect(await fits(page)).toBe(true);
    await expect(publish).toBeDisabled();
    await press(save);
    await expect(status).toHaveText('Sektioner og menu er gemt. Butikken er uændret.');
    const saved = [
      { key: 'hair', inMenu: true, onHome: true, da: { name: 'Hår og styling', text: 'Klip hjemme uden rod.' } },
      { key: 'grooming', inMenu: true, onHome: false, da: { name: 'Grooming', text: '' } },
      { key: 'wellness', inMenu: false, onHome: false, da: { name: 'Wellness', text: '' } }];
    expect(editor.cms.layout.draft.groups).toEqual(saved);
    expect(editor.cms.published()).toBe(null);
    await expect(save).toBeDisabled();

    await press(publish);
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('Udgiv menu og produktgrupper sammen med alle gemte sektioner (0)?');
    await expect(dialog).toContainText('I menuen: Hår og styling, Grooming.');
    await expect(dialog).toContainText('På forsiden: Hår og styling.');
    await press(dialog.getByRole('button', { name: 'Bekræft', exact: true }));
    await expect(status).toHaveText('Sektioner og menu er udgivet.');
    expect(editor.cms.published().groups).toEqual(saved);

    await page.reload();
    await expect(summary).toHaveText('I menuen: Hår og styling, Grooming. På forsiden: Hår og styling.');
    await expect(save).toBeDisabled();
    await press(page.getByRole('button', { name: 'Fortryd udgivelsen af sektioner og menu' }));
    await expect(dialog).toContainText('Gendan den forrige udgivelse af sektioner, menu og produktgrupper?');
    await press(dialog.getByRole('button', { name: 'Bekræft', exact: true }));
    await expect(status).toContainText('Forrige visning er gendannet');
    expect(editor.cms.published()).toBe(null);
    expect(editor.cms.layout.draft.groups).toEqual(saved);
    expect(editor.refused).toEqual([]);
  } finally { await editor.close(); }
});

test('a group without a usable name is not sent, and the message names it', async ({ page }) => {
  const editor = await open(page, '#butik/links/da');
  // The row's own name follows what is typed, so it is found by its place.
  const name = page.locator('[data-group-list] fieldset').nth(1).getByLabel('Navn');
  try {
    for (const wrong of ['   ', '<b>']) {
      await name.fill(wrong);
      await page.getByRole('button', { name: 'Gem sektioner og menu' }).click();
      await expect(page.locator('[data-module-status]')).toContainText('Skriv et kort navn med bogstaver eller tal');
    }
    await expect(page.locator('[data-module-status]')).toContainText('Produktgruppen <b>');
    expect(editor.cms.calls.some(call => call.operation === 'room-modules-draft')).toBe(false);
  } finally { await editor.close(); }
});

test('a group that joins the shop later waits until somebody chooses it', async ({ page }) => {
  const editor = await open(page);
  const { layout } = editor.cms;
  try {
    layout.version = crypto.randomUUID();
    layout.draft = { revision: crypto.randomUUID(), blocks: [], groups: [
      { key: 'hair', inMenu: true, onHome: false, da: { name: 'Hår', text: '' } }] };
    await page.goto(editor.url + '#butik/links/da');
    await page.reload();
    await expect(page.locator('[data-group-summary]')).toHaveText('I menuen: Hår. På forsiden: ingen grupper.');
    await expect(page.locator('[data-group-list] legend')).toHaveText(['1. Hår', '2. Grooming', '3. Wellness']);
    await expect(page.getByRole('button', { name: 'Gem sektioner og menu' })).toBeDisabled();
  } finally { await editor.close(); }
});

test('a Danish shop never meets English or another shop, and saves Danish alone', async ({ page }) => {
  const editor = await open(page);
  const foreign = /engelsk|english|begge sprog|HER NORDIC|blender|mint/i;
  const seen = () => page.evaluate(() => [document.title, document.body.innerText,
    ...[...document.querySelectorAll('[aria-label], [placeholder]')].filter(item => item.checkVisibility())
      .map(item => item.getAttribute('aria-label') + ' ' + item.getAttribute('placeholder'))].join('\n'));
  try {
    await expect(page).toHaveTitle('Anden Butik kladde');
    await expect(page.locator('#cms-translate, #room-locale-review')).toHaveCount(2);
    for (const hidden of ['#cms-translate', '#room-locale-review', '[data-shop-language]', '.hero[lang=en]'])
      await expect(page.locator(hidden)).toBeHidden();
    // The field view: one field for each text.
    await expect(page.locator('#cms-fields textarea')).toHaveCount(2);
    expect(await seen()).not.toMatch(foreign);
    await page.locator('#cms-fields textarea').first().fill('Ny dansk overskrift');
    await page.getByRole('button', { name: 'Gem kladden' }).click();
    await expect(page.locator('#cms-status')).toHaveText('Gemt. Den udgivne tekst er uændret.');
    expect(editor.cms.text.draft.content).toEqual({ schemaVersion: 'v2', catalogueVersion: secondShop.catalogueVersion,
      da: { fields: { cms_3c4d5e6f: { kind: 'plain', text: 'Ny dansk overskrift' }, cms_7g8h9j2k: { kind: 'plain', text: 'Udstyr til hverdagen.' } } } });

    for (const [hash, shown] of [['home', 'Produktgrupper'], ['product', 'Skægtrimmer'], ['links', 'Produktgrupper']]) {
      await page.goto(editor.url + '#butik/' + hash + '/da');
      await expect(page.locator('#main').getByText(shown).filter({ visible: true }).first()).toBeVisible();
      expect(await seen()).not.toMatch(foreign);
      expect(await fits(page)).toBe(true);
    }
    // An address with a language the shop does not have opens the fields.
    await page.goto(editor.url + '#butik/home/en');
    await expect(page.locator('#cms-fields')).toBeVisible();

    // Every kind of section is written once, and is complete without English.
    await page.goto(editor.url + '#butik/product/da');
    for (const kind of ['benefits', 'comparison', 'callout', 'faq']) {
      await page.getByRole('button', { name: 'Tilføj sektion' }).click();
      await expect(page.locator('#shop-add')).toBeVisible();
      expect(await seen()).not.toMatch(foreign);
      await page.locator('#shop-add [data-kind=' + kind + ']').click();
    }
    const canvas = page.locator('[data-module-preview]');
    await canvas.getByRole('button', { name: 'Tilføj fordel' }).click();
    await expect(canvas.locator('.room-content-benefits li')).toHaveCount(2);
    await canvas.locator('.room-content-benefits li').first().getByRole('button', { name: 'Flyt fordel 1 ned' }).click();
    await page.locator('[data-module-save]').click();
    await expect(page.locator('[data-module-status]')).toContainText('Udfyld alle felter i modul');
    expect(await seen()).not.toMatch(foreign);
    for (const input of await canvas.locator('.shop-text').all()) if (!await input.inputValue()) await input.fill('Dansk');
    await page.locator('[data-module-save]').click();
    await expect(page.locator('[data-module-status]')).toHaveText('Sektioner og menu er gemt. Butikken er uændret.');
    expect(editor.cms.layout.draft.blocks.map(block => block.kind)).toEqual(['benefits', 'comparison', 'callout', 'faq']);
    expect(editor.cms.layout.draft.blocks[0].da.items).toHaveLength(2);
    expect(editor.cms.layout.draft.blocks[1].columns).toEqual({ da: { ours: 'Anden Butik', theirs: 'Dansk' } });
    expect(editor.cms.layout.draft.groups.map(group => [group.key, group.inMenu])).toEqual([['grooming', true], ['hair', true], ['wellness', true]]);
    expect(editor.refused).toEqual([]);
    await page.reload();
    await expect(canvas.locator('.room-content-benefits li')).toHaveCount(2);
    await expect(page.locator('[data-module-save]')).toBeDisabled();
  } finally { await editor.close(); }
});

test('the front page shows its groups, and the shop’s own page gets them without English', async ({ page }) => {
  const editor = await open(page, '#butik/home/da');
  await page.route(secondShop.page.origin + '/?cms-preview*', route => route.fulfill({ contentType: 'text/html', body: `<body><script>
    onmessage = event => {
      const draft = event.data;
      if (draft.type === 'room-edit-show') return;
      document.body.textContent = JSON.stringify({ ...draft, media: undefined });
      parent.postMessage(draft.type === 'room-draft' ? 'room-rendered' : { type: 'room-edit-rendered', route: draft.route, version: draft.version }, event.origin);
    };
    parent.postMessage('room-ready', '*');
  </script></body>` }));
  const canvas = page.locator('[data-module-preview]'), cards = canvas.locator('.site-groups article h3');
  const wanted = [{ key: 'grooming', inMenu: true, onHome: true, da: { name: 'Grooming', text: '' } },
    { key: 'hair', inMenu: true, onHome: false, da: { name: 'Hår', text: '' } },
    { key: 'wellness', inMenu: true, onHome: true, da: { name: 'Wellness', text: '' } }];
  try {
    await expect(cards).toHaveText(['Grooming', 'Hår', 'Wellness']);
    await canvas.getByRole('link', { name: 'Ret produktgrupperne' }).click();
    await expect(page.locator('body')).toHaveAttribute('data-shop', 'links');
    await page.getByRole('group', { name: '2. Hår' }).getByLabel('Vis på forsiden').uncheck();
    await page.goBack();
    await expect(cards).toHaveText(['Grooming', 'Wellness']);

    await page.locator('[data-clean]').click();
    const clean = canvas.frameLocator('iframe').locator('body');
    await expect(clean).toContainText('"type":"room-draft"');
    await expect(canvas.locator('iframe')).toHaveAttribute('src', 'https://second-shop.test/?cms-preview#home/da');
    expect(JSON.parse(await clean.textContent())).toEqual({ type: 'room-draft', blocks: [], labels: secondShop.page.labels, groups: wanted,
      headline: 'Klar på fem minutter', lead: 'Udstyr til hverdagen.' });
    await page.locator('[data-clean]').click();

    await page.locator('#room-real-edit').click();
    const real = page.frameLocator('#shop-live iframe').locator('body');
    await expect(real).toContainText('"type":"room-edit-draft"');
    const draft = JSON.parse(await real.textContent());
    expect(draft.groups).toEqual(wanted);
    expect(JSON.stringify(draft)).not.toContain('"en":');
  } finally { await editor.close(); }
});

test('a shop with a fixed menu and no framed page offers only what it has', async ({ page }) => {
  const editor = await open(page, '#butik/home/da', packageShop);
  const canvas = page.locator('[data-module-preview]'), status = page.locator('[data-module-status]');
  try {
    await expect(page).toHaveTitle('Pakkebutik kladde');
    await expect(page.locator('[data-shop-page] option:not([hidden])')).toHaveText(['Forside']);
    for (const hidden of ['#room-real-edit', '#shop-menu', '#shop-footer', '#shop-groups', '[data-link-fields]', '#shop-live'])
      await expect(page.locator(hidden)).toBeHidden();
    await expect(canvas.getByRole('heading', { name: 'Pakker' })).toBeVisible();
    await expect(canvas).toContainText('Pakkernes navne, tekster og rækkefølge rettes i backoffice.');
    await expect(canvas).not.toContainText('Intet udgivet indhold');
    // The headline is plain words over the packages, not a large empty picture.
    expect((await canvas.locator('.site-hero').boundingBox()).height).toBeLessThan(300);
    expect(await fits(page)).toBe(true);

    await page.getByRole('button', { name: 'Tilføj sektion' }).click();
    await page.locator('#shop-add [data-kind=story]').click();
    for (const input of await canvas.locator('.room-content-story .shop-text').all()) await input.fill('Fri tekst');
    // A picture needs its one Danish description, and nothing in a language the shop does not have.
    await page.getByRole('button', { name: 'Tilføj sektion' }).click();
    await page.locator('#shop-add [data-kind=imageText]').click();
    for (const input of await canvas.locator('.room-content-imageText .shop-text').all()) await input.fill('Holdet');
    await canvas.locator('.room-content-imageText .shop-picture').click();
    const picker = page.getByRole('dialog'), use = picker.getByRole('button', { name: 'Brug billedet' });
    await picker.getByRole('button', { name: 'Billede 1' }).click();
    await expect(use).toBeDisabled();
    await expect(picker.locator('input:visible')).toHaveCount(1);
    await picker.locator('input:visible').fill('To kolleger på lageret');
    await use.click();
    await page.getByRole('button', { name: 'Gem modulkladde' }).click();
    await expect(status).toHaveText('Modulkladden er gemt. Butikken er uændret.');
    await page.getByRole('button', { name: 'Udgiv moduler' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Bekræft', exact: true }).click();
    await expect(status).toHaveText('Modulerne er udgivet i butikken.');
    expect(editor.cms.published().blocks.map(block => block.da)).toEqual([{ heading: 'Fri tekst', body: 'Fri tekst' }, { heading: 'Holdet', body: 'Holdet' }]);
    expect(editor.cms.published().blocks[1].images).toEqual([{ preset: 'team', alt: { da: 'To kolleger på lageret' } }]);
    expect(Object.keys(editor.cms.published())).toEqual(['revision', 'blocks']);

    await page.locator('[data-clean]').click();
    await expect(canvas.locator('.room-content-story')).toBeVisible();
    await expect(page.locator('iframe')).toHaveCount(0);
    // An address from another shop's editor says that this one has no such page.
    await page.goto(editor.url + '#butik/links/da');
    await page.reload();
    await expect(status).toHaveText('Menu og sidefod er ikke tilgængelige for denne butik.');
    expect(editor.refused).toEqual([]);
  } finally { await editor.close(); }
});
