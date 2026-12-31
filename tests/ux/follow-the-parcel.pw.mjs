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

// The cookie question covers the page until it is answered. These tests are about the page, so it is answered before.
test.beforeEach(({ page }) => page.addInitScript(() => localStorage.setItem('mr-software-consent-6', 'necessary')));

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
  await expect(page.locator('.journey-letter')).toHaveCount(0);
  const faint = items => items.filter(item => !item.closest('.minimum-follow') && +getComputedStyle(item).opacity < 1).length;
  expect(await page.locator('main *').evaluateAll(faint)).toBe(0);
  // The parcel story is CSS only, so it still runs to its last stop.
  expect((await at(page, 1)).picture).toBe('received');
});

test('the headline writes itself letter by letter and ends as it was written', async ({ page }) => {
  // Hold the letters halfway from the moment they are made. The page's other scripts can take longer than the letters.
  await page.addInitScript(() => new MutationObserver((changes, observer) => {
    if (!document.querySelector('.journey-letter')) return;
    observer.disconnect();
    window.held = document.querySelector('#hero h1').getAnimations({ subtree: true });
    for (const letter of held) { letter.pause(); letter.currentTime = 600; }
  }).observe(document, { childList: true, subtree: true }));
  for (const locale of publicLocales) {
    const html = await (await page.request.get(origin + localeHome(locale))).text();
    const written = html.match(/<h1 id="home-hero-title"[^>]*>(.*?)<\/h1>/s)[1];
    await page.goto(origin + localeHome(locale), { waitUntil: 'load' });
    const title = page.locator('#hero h1');
    const text = await title.textContent();
    const during = await title.evaluate(node => ({
      letters: [...node.querySelectorAll('.journey-letter')].map(letter => +getComputedStyle(letter).opacity),
      name: node.ariaLabel, box: node.getBoundingClientRect().toJSON(),
    }));
    expect(during.letters, locale).toHaveLength(text.replace(/\s/g, '').length);
    expect(during.letters[0], locale).toBe(1);
    expect(during.letters.at(-1), locale).toBe(0);
    expect(during.name, locale).toBe(text);
    await page.evaluate(() => { for (const letter of held) letter.finish(); });
    await expect(page.locator('.journey-letter'), locale).toHaveCount(0);
    expect(await title.innerHTML(), locale).toBe(written);
    await expect(title).not.toHaveAttribute('aria-label');
    // Nothing moves when the letters become the headline again.
    const after = await title.evaluate(node => node.getBoundingClientRect().toJSON());
    expect(Math.abs(after.width - during.box.width), locale).toBeLessThan(1);
    expect(Math.abs(after.height - during.box.height), locale).toBeLessThan(1);
  }
});

test('Pause motion and reduced motion show the whole headline at once', async ({ page }) => {
  await page.goto(origin + '/da/');
  await page.locator('.minimum-motion-toggle').check();
  await expect(page.locator('.journey-letter')).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => new MutationObserver(() => {
    if (document.querySelector('.journey-letter')) window.lettersSeen = true;
  }).observe(document, { childList: true, subtree: true }));
  await page.reload({ waitUntil: 'networkidle' });
  expect(await page.evaluate(() => window.lettersSeen)).toBeUndefined();
  await expect(page.locator('#hero h1')).toBeVisible();
});
