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

test('the parcel goes from packed to handed over', async ({ page }) => {
  await page.goto(origin + '/da/');
  const seen = [];
  for (const part of [0, .36, .62, 1]) seen.push(await at(page, part));
  expect(seen.map(item => item.picture)).toEqual(['ready', 'transit', 'ramp', 'received']);
  for (const item of seen) {
    expect(item.headings.every(text => text.trim())).toBe(true);
    expect(item.words.every(text => text.trim())).toBe(true);
    expect(item.sideways).toBe(false);
  }
  // Every picture is a real one that loads, also when it waits outside the screen.
  await expect.poll(() => page.locator('.minimum-journey-image').evaluateAll(images => images.every(image => image.complete && image.naturalWidth > 0))).toBe(true);
  // A link to the last part opens the last part.
  await page.goto(origin + '/da/#fremme');
  await expect(page.locator('#fremme h2')).toBeVisible();
  await expect(page.locator('#fremme h2')).toBeInViewport();
});

test('the story stays on the page in every language', async ({ page }) => {
  for (const locale of publicLocales) {
    await page.goto(origin + localeHome(locale));
    const last = await at(page, 1);
    expect(last.picture, locale).toBe('received');
    expect(last.headings.every(text => text.trim()), locale).toBe(true);
    expect(last.sideways, locale).toBe(false);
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

test('Pause motion shows everything at once', async ({ page }) => {
  await page.goto(origin + '/da/');
  await expect.poll(() => page.locator('[data-mr-reveal="pending"]').count()).toBeGreaterThan(0);
  await page.locator('.minimum-motion-toggle').check();
  await expect(page.locator('.minimum-journey-image')).toHaveCount(4);
  for (const image of await page.locator('.minimum-journey-image').all()) await expect(image).toBeVisible();
  expect(await page.locator('main *').evaluateAll(items => items.filter(item => +getComputedStyle(item).opacity < 1).length)).toBe(0);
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
