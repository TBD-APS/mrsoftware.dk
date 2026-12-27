// The public site's motion: the parcel story on the front page, and the parts of every page that land as you scroll.
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { localeHome, publicLocales } from '../../tools/azure-locales.mjs';
import { createAzurePublicOrigin } from '../../tools/azure-public-origin.mjs';
import { packageAzurePublic } from '../../tools/package-azure-public.mjs';

let temp, server, origin;
test.beforeAll(async () => {
  temp = await mkdtemp(join(tmpdir(), 'follow-the-parcel-'));
  await packageAzurePublic(join(temp, 'bundle'), undefined, { profile: 'minimum' });
  server = createAzurePublicOrigin(join(temp, 'bundle'), { profile: 'minimum' });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  origin = 'http://127.0.0.1:' + server.address().port;
});
test.afterAll(async () => {
  if (server) await new Promise(resolve => { server.close(resolve); server.closeAllConnections(); });
  if (temp) await rm(temp, { recursive: true, force: true });
});

// What a visitor sees at one point of the story: 0 is where it locks, 1 where it lets go.
const at = (page, part) => page.evaluate(async part => {
  const story = document.querySelector('.minimum-follow');
  const top = story.getBoundingClientRect().top + scrollY;
  scrollTo({ top: top + (story.offsetHeight - innerHeight) * part, behavior: 'instant' });
  await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
  const seen = selector => [...story.querySelectorAll(selector)].filter(item => +getComputedStyle(item).opacity > .5);
  const textBox = item => { const range = document.createRange(); range.selectNodeContents(item); return range.getBoundingClientRect(); };
  const headings = seen('h2'), words = seen('.minimum-follow-line, .minimum-bullets');
  const frames = [...story.querySelectorAll('.minimum-follow-picture')].map(item => item.getBoundingClientRect());
  const onTop = frames.findLastIndex(frame => frame.left < innerWidth / 2 + frame.width / 4);
  const image = story.querySelectorAll('.minimum-journey-image')[onTop].getBoundingClientRect();
  const frame = frames[onTop], texts = [...headings, ...words].map(textBox);
  return {
    headings: headings.map(item => item.textContent), words: words.map(item => item.textContent),
    // The name in the page, not currentSrc: that one is empty until a waiting picture starts to load.
    picture: story.querySelectorAll('.minimum-journey-image')[onTop].getAttribute('src').split('/').pop().replace(/\.webp$/, ''),
    pictureTop: frame.top,
    filled: image.left <= frame.left + 1 && image.right >= frame.right - 1,
    // The words never lie on the picture, and the heading stands above the words.
    clear: texts.every(text => text.right <= frame.left || text.bottom <= frame.top),
    ordered: words.length === 1 && texts[0].bottom <= texts[1].top + 1,
    fits: [...headings, ...words].every(item => item.scrollWidth <= item.clientWidth + 1),
    sideways: document.documentElement.scrollWidth > innerWidth,
  };
}, part);

test('the parcel goes from packed to handed over while the picture stays in place', async ({ page, isMobile }) => {
  await page.goto(origin + '/da/');
  const seen = [];
  for (const part of [0, .36, .62, 1]) seen.push(await at(page, part));
  expect(seen.map(item => item.picture)).toEqual(['ready', 'transit', 'ramp', 'received']);
  expect(seen.map(item => item.headings)).toEqual([['Se varen undervejs'], ['Se varen undervejs'], ['Se varen undervejs'], ['Varen er fremme']]);
  expect(seen.map(item => item.words)).toEqual([['Ordren går afsted'], ['Status følger med'], ['Modtagelsen bliver registreret'],
    ['Tæl det der er kommetSkriv hvis noget manglerGem billedet på sagen']]);
  // The pictures stand still on the screen from the first to the last.
  for (const item of seen) expect(Math.abs(item.pictureTop - seen[0].pictureTop)).toBeLessThanOrEqual(1);
  if (!isMobile) expect(Math.abs(seen[0].pictureTop)).toBeLessThanOrEqual(1);
  // Every picture is a real one that loads, also when it waits outside the screen.
  await expect.poll(() => page.locator('.minimum-journey-image').evaluateAll(images => images.every(image => image.complete && image.naturalWidth > 0))).toBe(true);
  // A link to the last part opens the last part.
  await page.goto(origin + '/da/#fremme');
  await expect(page.locator('#fremme h2')).toHaveCSS('opacity', '1');
  await expect(page.locator('#fremme h2')).toBeInViewport();
});

test('the story keeps its words beside or above the picture in every language and width', async ({ page, isMobile }) => {
  for (const [width, height] of isMobile ? [[320, 640], [390, 844], [768, 1024]] : [[1024, 700], [1440, 900], [2200, 1200]]) {
    await page.setViewportSize({ width, height });
    for (const locale of publicLocales) {
      await page.goto(origin + localeHome(locale));
      // Also just before it locks and just after it lets go.
      for (const part of [-.12, .05, .36, .62, 1, 1.12]) {
        const { clear, ordered, fits, filled, sideways } = await at(page, part);
        expect({ clear, ordered, fits, filled, sideways }, `${locale} at ${width} pixels, ${part}`)
          .toEqual({ clear: true, ordered: true, fits: true, filled: true, sideways: false });
      }
    }
  }
});

test('the parts of a page land as they come into view, and all of them do', async ({ page }) => {
  for (const path of ['/da/', '/da/products/tradey/', '/da/privacy-policy/', '/da/sikkerhed-og-dataprivatliv/']) {
    await page.goto(origin + path);
    const waiting = page.locator('[data-mr-reveal="pending"]');
    await expect.poll(() => waiting.count(), path).toBeGreaterThan(0);
    // The first screen is never hidden.
    expect(await waiting.evaluateAll(items => items.every(item => item.getBoundingClientRect().top >= innerHeight)), path).toBe(true);
    await expect.poll(async () => {
      await page.mouse.wheel(0, 700);
      return waiting.count();
    }, { message: path, timeout: 30_000 }).toBe(0);
  }
});

test('Pause motion shows everything at once and puts the pictures beside or under each other', async ({ page, isMobile }) => {
  await page.goto(origin + '/da/');
  await expect.poll(() => page.locator('[data-mr-reveal="pending"]').count()).toBeGreaterThan(0);
  await page.locator('.minimum-motion-toggle').check();
  const boxes = await page.locator('.minimum-journey-image').evaluateAll(images => images.map(image => image.getBoundingClientRect().toJSON()));
  for (const [index, box] of boxes.entries()) for (const other of boxes.slice(index + 1)) {
    expect(box.right <= other.left || other.right <= box.left || box.bottom <= other.top || other.bottom <= box.top).toBe(true);
  }
  if (isMobile) expect(boxes.every((box, index) => !index || box.top > boxes[index - 1].top)).toBe(true);
  expect(await page.locator('main *').evaluateAll(items => items.filter(item => +getComputedStyle(item).opacity < 1).length)).toBe(0);
  // The pause and the band share one line.
  const [label, band] = await page.locator('.minimum-motion label, .minimum-flow').evaluateAll(items => items.map(item => item.getBoundingClientRect().toJSON()));
  expect(band.left).toBeGreaterThanOrEqual(label.right);
  expect(band.top).toBeLessThan(label.bottom);
});

test('a visitor who asks for reduced motion gets the whole page as it stands', async ({ page }) => {
  const loaded = [];
  page.on('request', request => loaded.push(new URL(request.url()).pathname));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(origin + '/da/', { waitUntil: 'networkidle' });
  expect(loaded).toContain('/js/motion.js');
  expect(loaded.filter(path => path.includes('delight'))).toEqual([]);
  await expect(page.locator('link[href="/css/delight.css"], [data-mr-reveal]')).toHaveCount(0);
  expect(await page.locator('main *').evaluateAll(items => items.filter(item => +getComputedStyle(item).opacity < 1).length)).toBe(0);
  expect(await page.evaluate(() => document.querySelector('.minimum-follow').getAnimations({ subtree: true }).length)).toBe(0);
});

test('the page is whole when the motion package cannot be fetched', async ({ page }) => {
  await page.route('**/js/delight/motion.js', route => route.abort());
  const refused = page.waitForEvent('requestfailed', request => request.url().endsWith('/js/delight/motion.js'));
  await page.goto(origin + '/da/');
  await refused;
  await expect(page.locator('[data-mr-reveal]')).toHaveCount(0);
  const faint = items => items.filter(item => !item.closest('.minimum-follow') && +getComputedStyle(item).opacity < 1).length;
  expect(await page.locator('main *').evaluateAll(faint)).toBe(0);
  // The parcel story is CSS only, so it still runs to its last stop.
  expect((await at(page, 1)).picture).toBe('received');
});
