import { test, expect } from '@playwright/test';
import { startSite } from '../../tools/ux-site.mjs';
import { prepareContext } from './fixtures.mjs';

const publicBase = base => base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk');

for (const locale of ['', 'da/']) {
  test(`The logo strip loops seamlessly and can be paused: ${locale || '/'}`, async ({ page, context }) => {
    const app = await startSite();
    try {
      await prepareContext(context, app.base);
      await page.goto(publicBase(app.base) + locale);
      const band = page.locator('.logo-band');
      const strip = band.locator('[data-logo-marquee]');
      const groups = strip.locator('.logo-marquee-group');
      await band.scrollIntoViewIfNeeded();

      // One copy for people and screen readers, one hidden copy that only closes the loop.
      await expect(strip).toHaveClass(/is-moving/);
      await expect(groups).toHaveCount(2);
      await expect(groups.nth(1)).toHaveAttribute('aria-hidden', 'true');
      await expect(groups.nth(1).locator('img:not([alt=""])')).toHaveCount(0);
      await expect(strip.getByRole('img')).toHaveCount(28);
      await expect(groups.first()).toHaveCSS('animation-play-state', 'running');

      // Both copies are the same width and each fills the strip, so sliding one width lands on a copy.
      const [stripWidth, first, second] = await Promise.all([
        strip.evaluate(node => node.getBoundingClientRect().width),
        groups.nth(0).evaluate(node => node.offsetWidth),
        groups.nth(1).evaluate(node => node.offsetWidth),
      ]);
      expect(first).toBe(second);
      expect(first).toBeGreaterThanOrEqual(Math.floor(stripWidth));

      const toggle = band.getByRole('button', { name: locale ? 'Sæt logoerne på pause' : 'Pause logos' });
      await expect(toggle).toBeVisible();
      await toggle.click();
      await expect(groups.first()).toHaveCSS('animation-play-state', 'paused');
      const play = band.getByRole('button', { name: locale ? 'Start logoerne' : 'Play logos' });
      await expect(play).toBeFocused();
      await play.click();
      await expect(groups.first()).toHaveCSS('animation-play-state', 'running');

      // Nothing on the page scrolls sideways because of the strip.
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    } finally {
      await app.close();
    }
  });
}

test('The logo files wait until the page has loaded', async ({ page, context }) => {
  const app = await startSite();
  try {
    await prepareContext(context, app.base);
    const early = [];
    let loaded = false;
    page.on('load', () => { loaded = true; });
    page.on('request', request => { if (!loaded && request.url().includes('/assets/images/logos/')) early.push(request.url()); });
    await page.goto(publicBase(app.base));
    const band = page.locator('.logo-band');
    await band.scrollIntoViewIfNeeded();
    await expect(band.locator('[data-logo-marquee]')).toHaveClass(/is-moving/);
    // Once the page has loaded, the blank stand-ins are gone and the logos in view show their real files.
    await expect(band.locator('picture > source')).toHaveCount(0);
    const firstLogo = band.getByRole('img').first();
    await expect(firstLogo).toHaveJSProperty('complete', true);
    expect(await firstLogo.evaluate(node => node.currentSrc)).toContain('/assets/images/logos/maersk.svg');
    expect(early).toEqual([]);
  } finally {
    await app.close();
  }
});

test('Visitors who ask for less motion see the logos standing still', async ({ browser, page }) => {
  const app = await startSite();
  const context = await browser.newContext({ reducedMotion: 'reduce', viewport: page.viewportSize() });
  try {
    await prepareContext(context, app.base);
    const still = await context.newPage();
    await still.goto(publicBase(app.base));
    const band = still.locator('.logo-band');
    await band.scrollIntoViewIfNeeded();
    await expect(band.locator('.logo-marquee-group')).toHaveCount(1);
    await expect(band.locator('[data-logo-marquee]')).not.toHaveClass(/is-moving/);
    await expect(band.locator('.logo-marquee-toggle')).toBeHidden();
    await expect(band.getByRole('img')).toHaveCount(28);
    for (const image of await band.getByRole('img').all()) await expect(image).toBeVisible();
  } finally {
    await context.close();
    await app.close();
  }
});

test('Without JavaScript the logos stand still and wrap', async ({ browser, page }) => {
  const app = await startSite();
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: page.viewportSize() });
  try {
    await prepareContext(context, app.base);
    const plain = await context.newPage();
    await plain.goto(publicBase(app.base));
    const band = plain.locator('.logo-band');
    await expect(band.locator('.logo-marquee-group')).toHaveCount(1);
    await expect(band.locator('.logo-marquee-toggle')).toBeHidden();
    await expect(band.getByRole('heading', { name: 'Systems and carriers we connect to' })).toBeAttached();
    // Without JavaScript the real logo files load straight away.
    await band.scrollIntoViewIfNeeded();
    await expect(band.getByRole('img')).toHaveCount(28);
    for (const image of await band.getByRole('img').all()) {
      await expect(image).toBeVisible();
      expect(await image.evaluate(node => node.currentSrc)).toContain('/assets/images/logos/');
    }
    expect(await plain.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  } finally {
    await context.close();
    await app.close();
  }
});
