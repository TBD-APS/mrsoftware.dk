// The Room's editor with the shop's own page in it: the packaged editor, the page Shoppy built and the origin that serves
// them, with its own policies. Only sign-in, the CMS backend and the shop's answers are stand-ins.
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { roomCmsClient, roomCmsOrigin, roomInstallationId, roomOwnerId } from '../../cms/platform-cms.mjs';
import { createAzurePlatformCmsOrigin } from '../../tools/azure-platform-cms-origin.mjs';
import { packageRoomCmsBrowser } from '../../tools/package-azure-platform-cms-room.mjs';

const catalogueVersion = 'dff828e197c75e55bfe0280a8f771ae709afad1cc8ea84fe6bc81cd043a27c63';
const editor = fileURLToPath(new URL('../../cms/room-browser/', import.meta.url));
const backend = 'https://ca-the-room-cms-prod.internal.fixture1.swedencentral.azurecontainerapps.io';
const photo = await readFile(new URL('../../cms/room-browser/the-room-tour-base.webp', import.meta.url));
const asset = 'ast_' + 'b'.repeat(64);
const both = (heading, body) => ({ da: { heading, body }, en: { heading: heading + ' EN', body: body + ' EN' } });
const story = { id: '11111111-1111-4111-8111-111111111111', kind: 'story', ...both('Lavet til hverdagen', 'En kort historie.') };
const faq = { id: '22222222-2222-4222-8222-222222222222', kind: 'faq', ...both('Kan koppen vaskes?', 'Ja, på øverste hylde.') };
const table = { id: '33333333-3333-4333-8333-333333333333', kind: 'story', page: 'product', ...both('Kun på produktsiden', 'Mere om den.') };
const field = (id, label, da, en) => ({ id, label, kind: 'plain', maxLength: 100, defaults: { da: { text: da }, en: { text: en } } });
const offer = { productId: 'c0ffee00-0000-4000-8000-000000000001', sku: '100001', name: 'CREATE Mini Blender Mint', priceMinor: 39900, version: 1,
  available: 9, media: [{ kind: 'image', key: 'a'.repeat(64), alt: 'Blender', mime: 'image/webp' }] };
const round = { groupId: '44444444-4444-4444-8444-444444444444', productId: offer.productId, sku: offer.sku, title: offer.name, priceMinor: 29900,
  minQuantity: 10, maxQuantity: null, lastDay: '2099-01-10T22:59:59Z', expectedOn: '2099-02-01T00:00:00Z', units: 4, state: 'open', canJoin: true, served: false,
  restExpected: false, late: false, shopAsCheap: false };

let bundle, origin, shopDown = false;
const shopRequests = [];
test.beforeAll(async () => {
  const temp = await mkdtemp(join(tmpdir(), 'room-shop-page-'));
  bundle = join(temp, 'bundle');
  await packageRoomCmsBrowser(editor, bundle);
  origin = await createAzurePlatformCmsOrigin(bundle, {
    PLATFORM_CMS_ENABLED: 'true', ROOM_CMS_BROWSER: 'true', ROOM_CMS_OWNER_OBJECT_ID: roomOwnerId, PLATFORM_CMS_AUTHY_CLIENT_ID: roomCmsClient,
    PLATFORM_CMS_ORGANIZATION_ID: '1f6cd8b0-dff1-4f38-94b0-073cc61c93eb', PLATFORM_CMS_INSTALLATION_ID: roomInstallationId,
    PLATFORM_CMS_CATALOGUE_VERSION: catalogueVersion, AUTHY_CLIENT_ID: '07f7a70a-bb65-47a9-9bb1-267d20a82461', PLATFORM_CMS_PRIVATE_BACKEND: backend,
    ROOM_CMS_PRIVATE_BACKEND_SHA256: createHash('sha256').update(backend).digest('hex'),
  }, {
    authy: { server: 'https://authy.mrsoftware.dk', active: async () => true, validate: async token => token === 'room-token' ? { sub: roomOwnerId } : null },
    fetcher: async (input, init) => {
      const { pathname } = new URL(input);
      shopRequests.push(init.method + ' ' + pathname);
      if (shopDown) throw new TypeError('down');
      if (pathname.includes('/media/') || pathname.includes('/images/')) return new Response(photo, { headers: { 'Content-Type': 'image/webp' } });
      if (pathname.endsWith('/storefront')) return Response.json({ site: 'the-room', currency: 'DKK', payment: 'stripe', paymentMode: 'live', catalogue: [offer] });
      if (pathname.endsWith('/group-buys')) return Response.json({ rounds: [round] });
      return Response.json({}, { status: 404 });
    },
  });
  origin.listen(0, '127.0.0.1');
  await once(origin, 'listening');
});
test.afterAll(async () => {
  origin.close();
  await rm(join(bundle, '..'), { recursive: true, force: true });
});

const forward = route => new Promise((resolve, reject) => {
  const { pathname, search } = new URL(route.request().url());
  const req = request({ host: '127.0.0.1', port: origin.address().port, path: pathname + search, method: route.request().method(),
    headers: { ...route.request().headers(), host: 'cms.hernordic.com', cookie: '__Host-room-cms=room-token' } }, response => {
    const chunks = [];
    response.on('data', chunk => chunks.push(chunk));
    response.on('end', () => resolve(route.fulfill({ status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks) })));
  });
  req.on('error', reject);
  req.end();
});

async function open(page, { blocks = [story, faq, table], hash = '#butik/home/da', preview = true } = {}) {
  const saved = [], problems = [];
  let state = { supportsLabels: true, version: randomUUID(), draft: { revision: randomUUID(), blocks }, publishedRevision: null, canRollback: false };
  page.on('pageerror', error => problems.push(error.message));
  page.on('console', message => { if (/Content Security Policy|Refused to/.test(message.text())) problems.push(message.text()); });
  await page.route(roomCmsOrigin + '/**', route => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/cms/preview/' && !preview) return route.fulfill({ status: 404 });
    if (!pathname.startsWith('/api/cms/room/')) return forward(route);
    const operation = pathname.split('/').at(-1), body = route.request().postDataJSON();
    if (operation === 'open') return route.fulfill({ json: { context: { catalogueVersion }, canEdit: true, canPublish: true, record: { catalogueVersion,
      fields: [field('cms_2b3zvb6f', 'Overskrift', 'Smoothies på lidt plads', 'Smoothies in a little space'),
        field('cms_a6d8pmjn', 'Indledning', 'En kompakt blender.', 'A compact blender.')] } } });
    if (operation === 'room-modules-read') return route.fulfill({ json: state });
    if (operation === 'room-media-list') return route.fulfill({ json: { assets: [{ assetId: asset, type: 'image/webp' }] } });
    if (operation === 'room-media-preview') return route.fulfill({ contentType: 'image/webp', body: photo });
    saved.push({ operation, body });
    if (operation === 'draft') return route.fulfill({ json: { version: randomUUID(), revision: randomUUID() } });
    if (operation !== 'room-modules-draft') return route.fulfill({ status: 404, json: {} });
    state = { ...state, version: randomUUID(), draft: { revision: randomUUID(), blocks: body.blocks, ...(body.labels ? { labels: body.labels } : {}) } };
    return route.fulfill({ json: state });
  });
  await page.goto(roomCmsOrigin + '/cms/' + hash);
  return { saved, problems, shop: page.frameLocator('#shop-live iframe'), kinds: () => page.frameLocator('#shop-live iframe')
    .locator('.room-content-modules > *').evaluateAll(found => found.map(element => element.dataset.cmsSection)) };
}

test('staff write on the shop’s own page, move a section and save both parts as before', async ({ page, hasTouch }) => {
  const { shop, saved, problems, kinds } = await open(page);
  const press = target => hasTouch ? target.tap() : target.click();
  const headline = shop.locator('h1');
  await expect(headline).toHaveText('Smoothies på lidt plads');
  await expect(page.locator('.shop-stage-note')).toBeHidden();
  // It is the shop's page: its menu, its basket and its film stand around the draft.
  await expect(shop.getByRole('button', { name: 'Menu' })).toBeVisible();
  await expect(shop.getByRole('heading', { name: story.da.heading })).toBeVisible();
  await expect(page.locator('#cms-preview')).toBeHidden();

  await press(headline);
  const box = shop.getByRole('textbox');
  await expect(box).toHaveAccessibleName('Overskrift');
  await box.fill('Jul på lidt plads');
  await expect(headline).toHaveText('Jul på lidt plads');
  await page.keyboard.press('Enter');
  await expect(box).toHaveCount(0);
  await expect(page.locator('#cms-status')).toHaveText('Forsideteksten er ikke gemt endnu.');

  await press(shop.getByText(story.da.body));
  await box.fill('En længere historie.');
  await page.keyboard.press('Control+Enter');
  await expect(shop.getByText('En længere historie.')).toBeVisible();
  const bar = shop.getByRole('group', { name: '1 af 2 · Tekstsektion' });
  expect(await kinds()).toEqual(['story', 'faq']);
  await press(bar.getByRole('button', { name: 'Ned' }));
  await expect.poll(kinds).toEqual(['faq', 'story']);
  await expect(page.locator('[data-module-status]')).toContainText('flyttet til plads 2 af 2');
  await expect(shop.getByRole('group', { name: '2 af 2 · Tekstsektion' }).getByRole('button', { name: 'Ned' })).toBeDisabled();

  await page.getByRole('button', { name: 'Gem sektioner og links' }).last().click();
  await expect(page.locator('[data-module-status]')).toContainText('Butikken er uændret');
  await page.getByRole('button', { name: 'Gem kladden' }).click();
  await expect(page.locator('#cms-status')).toContainText('Gemt.');
  expect(saved.map(({ operation }) => operation)).toEqual(['room-modules-draft', 'draft']);
  expect(saved[0].body.blocks.map(block => block.id)).toEqual([faq.id, story.id, table.id]);
  expect(saved[0].body.blocks[1].da.body).toBe('En længere historie.');
  expect(saved[0].body.blocks[1].en).toEqual(story.en);
  expect(saved[0].body.labels).toBeUndefined();
  expect(JSON.stringify(saved[1].body.content.da)).toContain('Jul på lidt plads');
  expect(problems).toEqual([]);
  expect(shopRequests.filter(line => !line.startsWith('GET '))).toEqual([]);
});

test('settings, a new section, its picture and removal go through the shop’s page', async ({ page, hasTouch }) => {
  const { shop, saved, problems, kinds } = await open(page);
  const press = target => hasTouch ? target.tap() : target.click();
  await press(shop.getByText(story.da.body));
  await page.keyboard.press('Escape');
  await press(shop.getByRole('group', { name: '1 af 2 · Tekstsektion' }).getByRole('button', { name: 'Indstillinger' }));
  const panel = page.locator('#shop-live aside');
  await expect(panel.getByRole('heading', { name: '1 af 2 · Tekstsektion' })).toBeVisible();
  await panel.getByLabel('Overskrift · Dansk').fill('Skrevet i panelet');
  await expect(shop.getByRole('heading', { name: 'Skrevet i panelet' })).toBeVisible();
  await panel.getByRole('button', { name: 'Flyt modul 1 ned' }).click();
  await expect.poll(kinds).toEqual(['faq', 'story']);
  await expect(panel.getByRole('heading', { name: '2 af 2 · Tekstsektion' })).toBeVisible();
  await panel.getByRole('button', { name: 'Luk' }).click();
  await expect(panel).toBeHidden();

  await page.getByRole('button', { name: 'Tilføj sektion' }).click();
  await page.getByRole('dialog', { name: 'Tilføj sektion' }).getByRole('button', { name: 'Tilføj billede og tekst' }).click();
  await expect.poll(kinds).toEqual(['faq', 'story', 'imageText']);
  const missing = shop.locator('.room-picture-missing');
  await expect(missing).toBeInViewport();
  await press(missing);
  const dialog = page.locator('#shop-picture');
  await dialog.getByRole('button', { name: 'Billede 1' }).click();
  await dialog.getByLabel('Beskrivelse · Dansk').fill('En blender');
  await dialog.getByLabel('Beskrivelse · English').fill('A blender');
  await dialog.getByRole('button', { name: 'Brug billedet' }).click();
  await expect(shop.getByRole('img', { name: 'En blender' })).toHaveAttribute('src', /^blob:https:\/\/cms\.hernordic\.com\//);
  await expect.poll(() => shop.getByRole('img', { name: 'En blender' }).evaluate(image => image.naturalWidth)).toBeGreaterThan(0);

  page.once('dialog', dialog => dialog.dismiss());
  const bar = shop.getByRole('group', { name: '3 af 3 · Billede og tekst' });
  await press(bar.getByRole('button', { name: 'Fjern' }));
  await expect.poll(kinds).toEqual(['faq', 'story', 'imageText']);
  page.once('dialog', dialog => dialog.accept());
  await press(bar.getByRole('button', { name: 'Fjern' }));
  await expect.poll(kinds).toEqual(['faq', 'story']);
  expect(saved).toEqual([]);
  expect(problems).toEqual([]);
});

test('a section is dragged to its place on the shop’s page, and Escape leaves it alone', async ({ page, hasTouch }) => {
  test.skip(hasTouch, 'The grip of a finger is the same pointer; this one is a mouse.');
  const { shop, kinds } = await open(page);
  await shop.getByRole('heading', { name: story.da.heading }).hover();
  const bar = await shop.getByRole('group', { name: '1 af 2 · Tekstsektion' }).boundingBox();
  const target = await shop.locator('[data-cms-section="faq"]').boundingBox();
  const drag = async () => {
    await page.mouse.move(bar.x + 20, bar.y + 15);
    await page.mouse.down();
    await page.mouse.move(bar.x + 40, target.y + target.height / 2 + 20, { steps: 6 });
    await expect(shop.locator('.cms-drop')).toBeVisible();
  };
  await drag();
  await page.keyboard.press('Escape');
  await page.mouse.up();
  expect(await kinds()).toEqual(['story', 'faq']);
  await shop.getByRole('heading', { name: story.da.heading }).hover();
  await drag();
  await page.mouse.up();
  await expect.poll(kinds).toEqual(['faq', 'story']);
});

test('the page follows the chosen page, language and width, and hides every tool when asked', async ({ page, isMobile }) => {
  const { shop, problems } = await open(page);
  const width = () => shop.locator('html').evaluate(() => innerWidth);
  await expect(shop.getByRole('heading', { level: 1 })).toBeVisible();
  const choose = page.locator('[data-shop-width]');
  await expect(choose).toHaveValue(isMobile ? 'phone' : 'wide');
  await choose.selectOption('phone');
  await expect.poll(width).toBeLessThanOrEqual(390);
  await choose.selectOption('wide');
  await expect.poll(width).toBeGreaterThanOrEqual(1280);
  // The page is shrunk, never cut off.
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await choose.selectOption(isMobile ? 'phone' : 'wide');

  await page.locator('[data-shop-language]').selectOption('en');
  await expect(shop.getByRole('heading', { level: 1 })).toHaveText('Smoothies in a little space');
  await expect(shop.getByRole('heading', { name: story.en.heading })).toBeVisible();
  await page.locator('[data-shop-language]').selectOption('da');
  await page.locator('[data-shop-page]').selectOption('product');
  await expect(shop.getByRole('heading', { level: 1, name: offer.name })).toBeVisible();
  await expect(shop.getByRole('heading', { name: table.da.heading })).toBeVisible();
  await expect(shop.getByRole('heading', { name: story.da.heading })).toHaveCount(0);

  // What the shop itself adds to the page is there too, and leads nowhere from here.
  const group = shop.locator('.room-group-line').getByRole('link');
  await expect(group).toBeVisible();
  await group.click();
  await expect(page.locator('.shop-stage-note')).toHaveText('Links, køb og tilmelding er slået fra her.');
  await expect(shop.getByRole('heading', { level: 1, name: offer.name })).toBeVisible();

  await shop.getByRole('button', { name: 'Køb nu' }).first().click();
  await expect(page.locator('.shop-stage-note')).toHaveText('Links, køb og tilmelding er slået fra her.');
  await page.getByRole('button', { name: 'Vis uden værktøjer' }).click();
  await shop.getByRole('heading', { name: table.da.heading }).click();
  await expect(shop.getByRole('textbox')).toHaveCount(0);
  await expect(shop.locator('.cms-bar')).toBeHidden();
  await page.getByRole('button', { name: 'Redigér sektioner' }).click();
  await shop.getByRole('heading', { name: table.da.heading }).click();
  await expect(shop.getByRole('textbox')).toHaveValue(table.da.heading);

  // The remaining pages keep the editor's own drawing, and the shop's page is there again afterwards.
  await page.locator('[data-shop-page]').selectOption('links');
  await expect(page.locator('#shop-live')).toBeHidden();
  await expect(page.locator('#shop-menu')).toBeVisible();
  await page.locator('[data-shop-page]').selectOption('home');
  await expect(shop.getByRole('heading', { level: 1 })).toHaveText('Smoothies på lidt plads');
  expect(problems).toEqual([]);
});

test('menu words are written in the shop’s own menu and saved with the sections', async ({ page, hasTouch }) => {
  const { shop, saved } = await open(page);
  const press = target => hasTouch ? target.tap() : target.click();
  await press(shop.getByRole('button', { name: 'Menu' }));
  await press(shop.locator('[data-cms-text="menuUniverse"]'));
  const box = shop.getByRole('textbox', { name: 'Menu · Univers' });
  await box.fill('Gode idéer');
  await page.keyboard.press('Enter');
  await expect(shop.locator('[data-cms-text="menuUniverse"]')).toHaveText('Gode idéer');
  await page.getByRole('button', { name: 'Gem sektioner og links' }).last().click();
  await expect(page.locator('[data-module-status]')).toContainText('Butikken er uændret');
  expect(saved[0].body.labels.da.menuUniverse).toBe('Gode idéer');
});

test('without the shop’s page the editor says so and keeps working on its own drawing', async ({ page }) => {
  const { problems } = await open(page, { preview: false });
  await expect(page.locator('#shop-simple')).toContainText('forenklet visning');
  await expect(page.locator('#shop-live')).toBeHidden();
  const box = page.locator('[data-module-preview]').getByRole('textbox', { name: 'Overskrift · Dansk' }).first();
  await box.fill('Rettet i den enkle visning');
  await expect(page.locator('[data-module-status]')).toHaveText('Sektionerne er ikke gemt endnu.');
  expect(problems).toEqual([]);
});

test('a shop that does not answer still leaves the draft readable and editable', async ({ page }) => {
  shopDown = true;
  try {
    const { shop } = await open(page);
    await expect(shop.getByRole('heading', { level: 1 })).toHaveText('Smoothies på lidt plads');
    await expect(shop.getByRole('heading', { name: story.da.heading })).toBeVisible();
  } finally { shopDown = false; }
});
