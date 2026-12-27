// The pictures and films the owner publishes in the CMS, as a visitor sees them on the public site.
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { mediaPages, mediaSlots } from '../../cms/site-media-slots.mjs';
import { createPublicMedia } from '../../tools/azure-public-media.mjs';
import { createAzurePublicOrigin } from '../../tools/azure-public-origin.mjs';
import { packageAzurePublic } from '../../tools/package-azure-public.mjs';
import { picture, publishedList, siteMediaStorage } from '../helpers/site-media-fixture.mjs';

let temp, server, origin;
test.beforeAll(async () => {
  temp = await mkdtemp(join(tmpdir(), 'published-media-'));
  await packageAzurePublic(join(temp, 'bundle'), undefined, { profile: 'minimum' });
  // A wide picture in every place, so a portrait or a square place has to crop it.
  const [wide, narrow, film] = await Promise.all(['assets/images/stories/shipment/transit.webp', 'assets/images/stories/shipment/transit-mobile.webp', 'tests/fixtures/room-clip.mp4']
    .map(path => readFile(new URL('../../' + path, import.meta.url))));
  const files = new Map(), places = {};
  for (const slot of mediaSlots) {
    const media = places[slot.id] = picture(slot.id, { small: slot.kind === 'image', film: slot.kind === 'video' });
    files.set(media.picture.file, wide);
    if (media.small) files.set(media.small.file, narrow);
    if (media.film) files.set(media.film, film);
  }
  const storage = siteMediaStorage(publishedList(places), {}, { files });
  server = createAzurePublicOrigin(join(temp, 'bundle'), { profile: 'minimum', media: createPublicMedia(storage.settings), env: {} });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  origin = 'http://127.0.0.1:' + server.address().port;
});
test.afterAll(async () => {
  if (server) await new Promise(resolve => { server.close(resolve); server.closeAllConnections(); });
  if (temp) await rm(temp, { recursive: true, force: true });
});

for (const page_ of Object.keys(mediaPages)) {
  test('every filled place loads and keeps its shape on the page ' + mediaPages[page_], async ({ page, isMobile }) => {
    const failed = [];
    page.on('response', response => { if (response.status() >= 400) failed.push(response.url()); });
    await page.goto(origin + (page_ === 'home' ? '/da/' : `/da/products/${page_}/`));
    // The scroll story stacks its pictures and moves them with the page. Standing still, each has its own place.
    if (page_ === 'home') await page.locator('.minimum-motion-toggle').check();
    const slots = mediaSlots.filter(slot => slot.page === page_);
    const pictures = page.locator('img[src^="/media/"]');
    await expect(pictures).toHaveCount(slots.filter(slot => slot.kind === 'image').length);
    for (const image of await pictures.all()) {
      await image.scrollIntoViewIfNeeded();
      await expect.poll(() => image.evaluate(node => node.complete && node.naturalWidth), { message: await image.getAttribute('alt') }).toBeTruthy();
      // A phone gets the narrow file.
      expect(await image.evaluate(node => node.naturalWidth), await image.getAttribute('alt')).toBe(isMobile ? 900 : 2240);
    }
    for (const box of await page.locator('.minimum-media').evaluateAll(nodes => nodes.map(node => {
      const { width, height } = node.getBoundingClientRect();
      return { name: node.alt ?? node.getAttribute('aria-label'), ratio: width / height, card: Boolean(node.closest('.minimum-product-card')), right: Math.round(width) <= node.parentElement.closest('section, li').clientWidth };
    }))) {
      expect(box.ratio, box.name).toBeCloseTo(box.card ? 4 / 3 : 16 / 9, 1);
      expect(box.right, box.name).toBe(true);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    expect(failed).toEqual([]);
  });
}

test('a film waits for the visitor, then plays without sound', async ({ page }) => {
  const asked = [];
  page.on('request', request => { if (request.url().endsWith('.mp4')) asked.push(request.url()); });
  await page.goto(origin + '/da/products/roady/');
  const film = page.locator('video');
  await film.scrollIntoViewIfNeeded();
  await expect(film).toHaveAttribute('aria-label', 'roady-film på dansk');
  await expect(film).toHaveJSProperty('paused', true);
  expect(asked).toEqual([]);
  await film.evaluate(node => node.play());
  await expect.poll(() => film.evaluate(node => node.currentTime)).toBeGreaterThan(0.2);
  await expect(film).toHaveJSProperty('muted', true);
  expect(asked.length).toBeGreaterThan(0);
});

test('a card still opens its product when the visitor clicks its picture', async ({ page }) => {
  await page.goto(origin + '/da/');
  const card = page.locator('#shippy');
  await card.scrollIntoViewIfNeeded();
  await card.locator('img').click({ position: { x: 40, y: 40 }, force: true });
  await expect(page).toHaveURL(origin + '/da/products/shippy/');
});
