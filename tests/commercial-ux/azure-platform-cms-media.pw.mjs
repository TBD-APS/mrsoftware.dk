import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test as base, expect } from '@playwright/test';
import { mediaPages, mediaSlots } from '../../cms/site-media-slots.mjs';
import { createAzurePlatformCmsOrigin } from '../../tools/azure-platform-cms-origin.mjs';
import { packageAzurePlatformCms } from '../../tools/package-azure-platform-cms.mjs';
import { buildAzureHomeCatalogue } from '../../tools/platform-azure-home-catalogue.mjs';
import { fakeAuthy, fixtureOwner, platformFixture, settings } from '../helpers/platform-cms-fixture.mjs';
import { siteMediaBackend } from '../helpers/site-media-fixture.mjs';

const origin = 'https://cms.mrsoftware.dk';
const editor = origin + '/backoffice/cms/platform/';
const privateBackend = 'https://ca-platform-cms-prod.fixture1.swedencentral.azurecontainerapps.io';

const test = base.extend({
  // The CMS with a store for files. A test without one sees the editor as it is until the store is turned on.
  store: [undefined, { option: true }],
  cms: async ({ context, page, store }, use) => {
    const media = store && siteMediaBackend(store);
    const temp = await mkdtemp(join(tmpdir(), 'platform-cms-media-'));
    const platform = platformFixture(buildAzureHomeCatalogue(
      JSON.parse(await readFile(new URL('../../tools/azure-homepage-content.json', import.meta.url), 'utf8'))).documents['home-page'].fields, { media });
    let server;
    try {
      await packageAzurePlatformCms('.commercial-dist', join(temp, 'bundle'));
      server = await createAzurePlatformCmsOrigin(join(temp, 'bundle'), { ...settings, PLATFORM_CMS_PRIVATE_BACKEND: privateBackend },
        { authy: fakeAuthy, ownerSubject: fixtureOwner, fetcher: platform.fetcher, backendFingerprint: createHash('sha256').update(privateBackend).digest('hex') });
      server.listen(0, '127.0.0.1');
      await once(server, 'listening');
      await context.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        const response = await route.fetch({ url: 'http://127.0.0.1:' + server.address().port + url.pathname + url.search,
          headers: { ...await route.request().allHeaders(), host: url.host }, maxRedirects: 0 });
        try { await route.fulfill({ response }); } finally { await response.dispose(); }
      });
      await context.addCookies([{ name: '__Host-mr-platform-cms', value: 'cms-fixture-token', url: origin, secure: true, httpOnly: true }]);
      await use({ page, platform, media });
    } finally {
      try {
        // The page may still ask for something when the test is over. The server is gone then, and that is no failure.
        await context.unrouteAll({ behavior: 'ignoreErrors' });
        if (server) await new Promise((resolve, reject) => {
          server.close(error => error ? reject(error) : resolve());
          server.closeAllConnections();
        });
      } finally { await rm(temp, { recursive: true, force: true }); }
    }
  },
});

const sideways = locator => locator.evaluate(node => {
  const doc = node.contentDocument ?? node.ownerDocument;
  return doc.documentElement.scrollWidth - doc.defaultView.innerWidth;
});

test('the owner sees every place, what is missing, and where it sits on the page', async ({ cms: { page, platform } }) => {
  await page.goto(editor);
  await page.getByText('Billeder og film', { exact: true }).click();
  const panel = page.locator('#cms-media'), frame = page.locator('#cms-media-frame'), rows = page.locator('.cms-media-row');
  const actual = page.frameLocator('#cms-media-frame');
  let missing = 0;
  for (const [id, name] of Object.entries(mediaPages)) {
    const slots = mediaSlots.filter(slot => slot.page === id);
    await panel.getByRole('button', { name: new RegExp('^' + name + ' \\d+ af ' + slots.length + '$') }).click();
    await expect(rows.locator('strong')).toHaveText(slots.map(slot => slot.title));
    await expect(actual.locator('[data-media-slot]')).toHaveCount(slots.length);
    const empty = await actual.locator('[data-media-empty]').count();
    await expect(rows.filter({ hasText: 'Mangler' })).toHaveCount(empty);
    missing += empty;
    expect(await sideways(frame), id).toBeLessThanOrEqual(0);
  }
  await expect(page.locator('#cms-media-count')).toHaveText(`${mediaSlots.length - missing} af ${mediaSlots.length} på plads`);

  await rows.filter({ hasText: 'Hvad er Roady?' }).click();
  const film = actual.locator('[data-media-slot="roady-film"]');
  await expect(film).toHaveAttribute('data-media-shown', '');
  await expect(film).toBeInViewport();
  await expect(film).toContainText('Film mangler');
  await expect(page).toHaveURL(/#media-roady-film$/);
  await actual.locator('[data-media-slot="roady-screen"]').click();
  await expect(rows.filter({ hasText: 'Hvad kan det?' })).toHaveAttribute('aria-pressed', 'true');
  await expect(film).not.toHaveAttribute('data-media-shown');
  expect(await sideways(panel)).toBeLessThanOrEqual(0);
  // Without a store in the CMS there is nothing to press.
  await expect(page.locator('.cms-media-edit, #cms-media-offline:visible')).toHaveCount(0);
  expect(platform.calls.some(call => ['draft', 'publish', 'publish-preview'].includes(call.operation))).toBe(false);
});

test('a link to one place opens on that place, also after a reload', async ({ cms: { page } }) => {
  await page.goto(editor + '#media-home-william');
  for (const visit of ['first', 'reload']) {
    if (visit === 'reload') await page.reload();
    const place = page.frameLocator('#cms-media-frame').locator('[data-media-slot="home-william"]');
    await expect(place).toHaveAttribute('data-media-shown', '');
    const row = page.locator('.cms-media-row[aria-pressed="true"]');
    await expect(row).toContainText('Holdet: William');
    // Beside the page, the row and its place are in view together. On a phone the place comes first.
    if (page.viewportSize().width > 880) await expect(row).toBeInViewport();
  }
});


test('each parcel picture in the private preview can be selected without moving away', async ({ cms: { page } }) => {
  await page.goto(editor + '#media-home-ready');
  const actual = page.frameLocator('#cms-media-frame');
  const rows = page.locator('.cms-media-row');
  const scenes = ['home-ready', 'home-underway', 'home-ramp', 'home-arrived'];
  await expect(actual.locator('#minimum-motion')).toBeChecked();
  await expect(actual.locator('#minimum-motion')).toBeDisabled();
  await expect(actual.locator('.minimum-journey-image')).toHaveCount(scenes.length);
  for (const id of scenes) {
    await rows.and(page.locator(`[data-slot="${id}"]`)).click();
    const picture = actual.locator(`[data-media-slot="${id}"]`);
    await expect(picture).toHaveAttribute('data-media-shown', '');
    await expect(picture).toBeInViewport();
    await expect(page).toHaveURL(new RegExp(`#media-${id}$`));
  }
});

test('changing or reselecting a page clears the marked row, preview and place URL', async ({ cms: { page } }) => {
  await page.goto(editor + '#media-home-ready');
  const panel = page.locator('#cms-media');
  const rows = page.locator('#cms-media-list button');
  const actual = page.frameLocator('#cms-media-frame');
  await expect(rows.and(page.locator('[aria-pressed="true"]'))).toHaveCount(1);
  await expect(actual.locator('[data-media-shown]')).toHaveCount(1);
  await panel.locator('[data-page="home"]').click();
  await expect(rows.and(page.locator('[aria-pressed="true"]'))).toHaveCount(0);
  await expect(actual.locator('[data-media-shown]')).toHaveCount(0);
  // Preserve the main CMS document deep link; only the media fragment is cleared.
  await expect(page).toHaveURL(editor + '?document=home-page');
  await rows.and(page.locator('[data-slot="home-ready"]')).click();
  await expect(page).toHaveURL(/#media-home-ready$/);
  await panel.locator('[data-page="roady"]').click();
  await expect(rows.and(page.locator('[aria-pressed="true"]'))).toHaveCount(0);
  await expect(actual.locator('[data-media-slot="roady-film"]')).toBeVisible();
  await expect(actual.locator('[data-media-shown]')).toHaveCount(0);
  await expect(page).toHaveURL(editor + '?document=home-page');
});

const photo = fileURLToPath(new URL('../../assets/images/stories/shipment/transit.webp', import.meta.url));
const clip = fileURLToPath(new URL('../fixtures/room-clip.mp4', import.meta.url));
// The picture as the owner sees it on the page: it is loaded, and this is its real width.
const shownWidth = image => image.evaluate(node => (node.complete ? node.naturalWidth : 0));

test.describe('with a store for files', () => {
  test.use({ store: { canPublish: true } });
  test.beforeEach(({ page }) => page.on('dialog', dialog => dialog.accept()));

  test('a picture goes from the computer to a draft, to the site and back', async ({ cms: { page, media } }) => {
    await page.goto(editor + '#media-home-start');
    const form = page.locator('.cms-media-edit'), status = form.getByRole('status'), row = page.locator('.cms-media-row[data-slot="home-start"]');
    const place = page.frameLocator('#cms-media-frame').locator('[data-media-slot="home-start"]');
    await expect(row).toContainText('Mangler');
    await expect(place).toContainText('Billede mangler');
    await form.locator('input[type=file]').setInputFiles(photo);
    await expect(status).toHaveText('Billedet er klar. Skriv, hvad man ser.');
    await expect(row).toContainText('Ikke gemt');
    await expect.poll(() => shownWidth(place)).toBe(2240);
    await expect(form.locator('.cms-media-thumbnail')).toBeInViewport();
    expect(media.calls.filter(call => call.operation !== 'site-media-read')).toEqual([]);

    // Without a description it is not saved, and the owner lands in the field that is missing.
    await form.getByLabel('Beskrivelse på dansk').fill('Kassen bliver kørt ud');
    await form.getByRole('button', { name: 'Gem kladde' }).click();
    await expect(status).toHaveText('Skriv en beskrivelse på engelsk.');
    await expect(form.getByLabel('Beskrivelse på engelsk')).toBeFocused();
    await form.getByLabel('Beskrivelse på engelsk').fill('The box is driven out');
    await form.getByRole('button', { name: 'Gem kladde' }).click();
    await expect(status).toHaveText('Kladden er gemt. Besøgende ser den ikke endnu.');
    await expect(row).toContainText('Kladde');
    expect(media.published()).toEqual({});
    const draft = media.draft()['home-start'];
    expect(draft).toMatchObject({ picture: { width: 2240, height: 1260 }, small: { width: 900, height: 506 }, alt: { da: 'Kassen bliver kørt ud', en: 'The box is driven out' } });
    // Drawn again and small enough for a phone.
    expect(media.files.get(draft.small.file).bytes.length).toBeLessThan(200_000);

    // The draft is still there after a reload, on the page and in the form.
    await page.reload();
    await expect.poll(() => shownWidth(place)).toBe(2240);
    await expect(place).toHaveAttribute('alt', 'Kassen bliver kørt ud');
    await expect(form.getByLabel('Beskrivelse på dansk')).toHaveValue('Kassen bliver kørt ud');

    const before = await page.locator('#cms-media-count').textContent();
    await form.getByRole('button', { name: 'Udgiv', exact: true }).click();
    await expect(status).toHaveText('Udgivet. Det kan ses på siden om et øjeblik. Åbn siden');
    await expect(status.getByRole('link')).toHaveAttribute('href', 'https://mrsoftware.dk/da/');
    await expect(status).toBeInViewport();
    await expect(row).toContainText('Udgivet');
    expect(media.published()['home-start']).toEqual(draft);
    expect(await page.locator('#cms-media-count').textContent()).toBe(before.replace(/^\d+/, number => String(Number(number) + 1)));
    await expect(form.getByRole('button', { name: 'Udgiv', exact: true })).toHaveCount(0);

    await form.getByRole('button', { name: 'Tag udgivelsen tilbage' }).click();
    await expect(row).toContainText('Kladde');
    expect(media.published()).toEqual({});
    await form.getByRole('button', { name: 'Fjern billedet' }).click();
    await expect(row).toContainText('Mangler');
    await expect(place).toContainText('Billede mangler');
    expect(media.draft()).toEqual({});
    expect(await sideways(page.locator('#cms-media'))).toBeLessThanOrEqual(0);
  });

  test('a film is saved and published in one step, with its first picture', async ({ cms: { page, media } }) => {
    await page.goto(editor + '#media-roady-film');
    const form = page.locator('.cms-media-edit'), place = page.frameLocator('#cms-media-frame').locator('[data-media-slot="roady-film"]');
    await form.locator('input[type=file]').setInputFiles(photo);
    await expect(form.getByRole('status')).toHaveText('Filmen skal være en MP4-fil.');
    // A computer that does not know MP4 gives the file no type.
    const untyped = await page.evaluateHandle(content => {
      const transfer = new DataTransfer();
      transfer.items.add(new File([new Uint8Array(content)], 'Levering.MP4'));
      return transfer;
    }, [...await readFile(clip)]);
    await form.dispatchEvent('drop', { dataTransfer: untyped });
    await expect(form.getByRole('status')).toHaveText('Filmen er klar. Skriv, hvad man ser.');
    await expect(place).toHaveAttribute('poster', /^blob:/);
    await expect.poll(() => place.evaluate(async node => { node.load(); await node.play().catch(() => {}); return node.duration; })).toBe(1);
    await form.getByLabel('Beskrivelse på dansk').fill('Varen bliver modtaget');
    await form.getByLabel('Beskrivelse på engelsk').fill('The goods are received');
    await form.getByRole('button', { name: 'Udgiv', exact: true }).click();
    await expect(form.getByRole('status')).toContainText('Udgivet.');
    const { film, picture } = media.published()['roady-film'];
    expect(media.files.get(film).bytes.equals(await readFile(clip))).toBe(true);
    expect(picture).toMatchObject({ width: 320, height: 180 });
  });

  test('a picture in the image is replaced, and comes back when the owner removes the new one', async ({ cms: { page, media } }) => {
    await page.goto(editor + '#media-home-hero');
    const form = page.locator('.cms-media-edit'), row = page.locator('.cms-media-row[data-slot="home-hero"]');
    const hero = page.frameLocator('#cms-media-frame').locator('[data-media-slot="home-hero"]');
    await expect(row).toContainText('På plads');
    const original = await hero.getAttribute('src');
    await form.locator('input[type=file]').setInputFiles(photo);
    await expect(hero).toHaveAttribute('src', /^blob:/);
    await form.getByRole('button', { name: 'Fortryd ændringer' }).click();
    await expect(hero).toHaveAttribute('src', original);
    await form.locator('input[type=file]').setInputFiles(photo);
    await form.getByLabel('Beskrivelse på dansk').fill('Ny kasse');
    await form.getByLabel('Beskrivelse på engelsk').fill('New box');
    await form.getByRole('button', { name: 'Udgiv', exact: true }).click();
    await expect(row).toContainText('Udgivet');
    await form.getByRole('button', { name: 'Fjern billedet' }).click();
    await expect(row).toContainText('Fjernes, når du udgiver');
    await expect(hero).toHaveAttribute('src', original);
    expect(Object.keys(media.published())).toEqual(['home-hero']);
    const confirmation = page.waitForEvent('dialog');
    await form.getByRole('button', { name: 'Udgiv uden billedet' }).click();
    expect((await confirmation).message()).toContain('Hentede kopier kan ikke kaldes tilbage');
    await expect(form.getByRole('status')).toContainText('Andre pladser påvirkes ikke');
    await expect(row).toContainText('På plads');
    expect(media.published()).toEqual({});
  });

  test('what goes wrong is said plainly, and nothing the owner wrote is lost', async ({ cms: { page, media } }) => {
    await page.goto(editor + '#media-home-start');
    const form = page.locator('.cms-media-edit'), status = form.getByRole('status'), save = form.getByRole('button', { name: 'Gem kladde' });
    const choose = (name, mimeType, buffer) => form.locator('input[type=file]').setInputFiles({ name, mimeType, buffer });
    await choose('IMG_1.HEIC', 'image/heic', Buffer.from('not readable here'));
    await expect(status).toHaveText('Browseren kan ikke læse HEIC-billeder. Gem billedet som JPG, og prøv igen.');
    await choose('note.txt', 'text/plain', Buffer.from('text'));
    await expect(status).toHaveText('Filen kan ikke læses som billede. Vælg et JPG, PNG eller WebP.');
    await form.locator('input[type=file]').setInputFiles(photo);
    await form.getByLabel('Beskrivelse på dansk').fill('Kassen');
    await form.getByLabel('Beskrivelse på engelsk').fill('The box');
    for (const [operation, code, answer, text] of [
      ['site-media-upload', 'store_unavailable', 503, 'CMS svarer ikke lige nu. Prøv igen om lidt.'],
      ['site-media-save', 'sign_in_required', 401, 'Du er logget ud. Log ind i en ny fane, og prøv igen her. Log ind'],
      ['site-media-save', 'unavailable_file', 400, 'Filen er ikke i CMS længere. Prøv at gemme igen.'],
    ]) {
      media.refuse(operation, code, answer);
      await save.click();
      await expect(status).toHaveText(text);
      await expect(save).toBeEnabled();
      await expect(form.getByLabel('Beskrivelse på dansk')).toHaveValue('Kassen');
    }
    // A second window was first. The newest is fetched, so the next try works.
    media.elsewhere('home-ready', undefined);
    await save.click();
    await expect(status).toContainText('Der er ændret noget i et andet vindue.');
    await save.click();
    await expect(status).toHaveText('Kladden er gemt. Besøgende ser den ikke endnu.');
    expect(Object.keys(media.draft())).toContain('home-start');
  });

  test('the form is on the screen for every place, and its answer stays there when the picture comes late', async ({ cms: { page } }) => {
    await page.goto(editor + '#media-home-hero');
    const form = page.locator('.cms-media-edit'), status = form.getByRole('status');
    for (const slot of mediaSlots.filter(item => item.page === 'home')) {
      await page.evaluate(hash => { location.hash = hash; }, '#media-' + slot.id);
      await expect(form).toHaveAttribute('aria-label', slot.title);
      await expect(form.locator('.cms-media-pick button')).toBeInViewport({ ratio: 0.9 });
    }
    // The last one on the page, so nothing below it helps.
    await form.locator('input[type=file]').setInputFiles(photo);
    await expect(status).toHaveText('Billedet er klar. Skriv, hvad man ser.');
    await form.getByLabel('Beskrivelse på dansk').fill('Kassen bliver kørt ud');
    await form.getByLabel('Beskrivelse på engelsk').fill('The box is driven out');
    await form.getByRole('button', { name: 'Gem kladde' }).click();
    await expect(status).toHaveText('Kladden er gemt. Besøgende ser den ikke endnu.');

    let send;
    const held = new Promise(resolve => { send = resolve; });
    await page.route('**/media-file', async route => { await held; await route.fallback(); });
    await page.reload();
    await form.getByRole('button', { name: 'Udgiv', exact: true }).click();
    await expect(status).toContainText('Udgivet.');
    await expect(status).toBeInViewport({ ratio: 0.9 });
    send();
    await expect.poll(() => form.locator('.cms-media-thumbnail').evaluate(image => image.naturalWidth)).toBeGreaterThan(0);
    await expect(status).toBeInViewport({ ratio: 0.9 });
  });

  test('a file can be dropped on the open place, and a picture on the page opens its form', async ({ cms: { page } }) => {
    await page.goto(editor);
    await page.getByText('Billeder og film', { exact: true }).click();
    await page.frameLocator('#cms-media-frame').locator('[data-media-slot="home-william"]').click();
    const form = page.locator('.cms-media-edit');
    await expect(form).toHaveAttribute('aria-label', 'Holdet: William');
    await expect(form).toBeInViewport();
    const bytes = [...await readFile(photo)];
    const data = await page.evaluateHandle(content => {
      const transfer = new DataTransfer();
      transfer.items.add(new File([new Uint8Array(content)], 'william.webp', { type: 'image/webp' }));
      return transfer;
    }, bytes);
    await form.dispatchEvent('drop', { dataTransfer: data });
    await expect(form.getByRole('status')).toHaveText('Billedet er klar. Skriv, hvad man ser.');
    for (const target of await form.locator('button:visible').all()) {
      const box = await target.boundingBox();
      expect(Math.min(box.width, box.height), await target.textContent()).toBeGreaterThanOrEqual(24);
    }
  });
});

test.describe('before publishing is turned on', () => {
  test.use({ store: { canPublish: false } });
  test('the owner can save a draft but not publish it', async ({ cms: { page } }) => {
    await page.goto(editor + '#media-home-start');
    const form = page.locator('.cms-media-edit');
    await form.locator('input[type=file]').setInputFiles(photo);
    await expect(form.getByRole('button', { name: 'Gem kladde' })).toBeVisible();
    await expect(form.getByRole('button', { name: /Udgiv/ })).toHaveCount(0);
  });
});

test('when the CMS does not answer, the list still works and the owner can try again', async ({ cms: { page, platform } }) => {
  platform.status(503);
  let refused = 0;
  await page.route('**/media-read', route => { refused += 1; return route.fulfill({ status: 503, json: { error: { code: 'platform_unavailable' } } }); });
  await page.goto(editor + '#media-home-hero');
  await expect(page.locator('#cms-media-offline')).toContainText('CMS svarer ikke lige nu. Du kan se pladserne, men ikke ændre dem.');
  await expect(page.locator('.cms-media-row[data-slot="home-hero"]')).toContainText('På plads');
  await page.locator('#cms-media-offline').getByRole('button', { name: 'Prøv igen' }).click();
  await expect.poll(() => refused).toBe(2);
});
