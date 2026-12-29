// End-to-end tests for the interactive order, using the real public package and all seven languages.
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
  temp = await mkdtemp(join(tmpdir(), 'order-journey-'));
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

test('receipt, hero and Roady use the same local order, reset on reload', async ({ page, isMobile }) => {
  const unexpected = [];
  page.on('pageerror', e => unexpected.push(e.message));
  page.on('request', request => {
    if (new URL(request.url()).origin !== origin || request.method() !== 'GET') unexpected.push(request.url());
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(origin + '/da/');
  await page.locator('[data-consent="necessary"]').click();
  const box = page.locator('.shipment-points button').first();
  const card = page.locator('#shipment-card');
  if (isMobile) await box.tap();
  else await box.hover();
  await expect(card).toContainText('Modtaget 22 / 24');
  if (!isMobile) await card.locator('a').hover();
  await card.locator('a').click();
  const add = page.getByRole('button', { name: 'En kasse mere' });
  await add.click();
  await expect(page.locator('.shipment-result')).toContainText('23/24');
  await add.click();
  await expect(add).toBeDisabled();
  await expect(page.locator('.shipment-result')).toContainText('Alle 24 kasser er fremme');
  await page.evaluate(() => scrollTo(0, 0));
  await box.click();
  await expect(card).toContainText('Alle 24 kasser er fremme');
  await page.keyboard.press('Escape');
  await expect(card).toBeHidden();
  await page.locator('.journey-shortcuts a[href="#roady"]').click();
  await expect(page.locator('#roady')).toBeVisible();
  await expect(page.locator('.shipment-trial')).toContainText('24 / 24');
  await page.reload();
  await expect(page.locator('.shipment-trial')).toContainText('22 / 24');
  expect(unexpected).toEqual([]);
});

test('each of the eight photo controls works in every locale', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const locale of publicLocales) {
    await page.goto(origin + localeHome(locale));
    if (locale === 'en') await page.locator('[data-consent="necessary"]').click();
    for (const frame of ['received', 'ready', 'ramp', 'transit']) {
      await expect(page.locator('#hero')).toHaveAttribute('data-frame', frame);
      for (const button of await page.locator('.shipment-points button').all()) {
        await expect(button).toHaveAccessibleName(/.+/);
        await button.click();
        await expect(page.locator('#shipment-card')).toContainText('#4082');
        await page.locator('#shipment-card button').click();
      }
      await page.locator('.shipment-switch button').last().click();
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    for (let i = 0; i < 4; i++) {
      await page.locator('.shipment-choices button').nth(i).click();
      const trial = page.locator('.shipment-trial');
      if (i < 3) await trial.getByRole('button').last().click();
      await expect(trial.locator('dd').first()).toHaveText(['74 / 11 / 100', 'B-04', '8', '22 / 24'][i]);
    }
  }
});

// Search engines follow addresses and read link texts. The scheduled Lighthouse check of the live site asks for both.
test('every link has an address, and the cookie link says what it opens', async ({ page }) => {
  for (const locale of publicLocales) {
    await page.goto(origin + localeHome(locale));
    await expect(page.locator('#shipment-card')).toBeAttached();
    await expect(page.locator('a:not([href])')).toHaveCount(0);
    if (locale === 'en') await expect(page.locator('#consent')).toBeVisible();
    await expect(page.locator('#consent a')).toHaveText(/cookies|informasjonskapsler|evästeistä/i);
  }
});

test('keyboard use holds the frame, Escape returns focus, reduced motion stops rotation', async ({ page }) => {
  await page.goto(origin + '/da/');
  await page.locator('[data-consent="necessary"]').click();
  await page.locator('.shipment-switch button').last().focus();
  await page.keyboard.press('Tab');
  const box = page.locator('.shipment-points button').first();
  await expect(box).toBeFocused();
  await expect(page.locator('#shipment-card')).toBeVisible();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Escape');
  await expect(box).toBeFocused();
  await expect(page.locator('#shipment-card')).toBeHidden();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.locator('.shipment-switch button').last().click();
  await expect(page.locator('#hero')).toHaveAttribute('data-frame', 'ready');
});

test('the first picture, four product links and contact survive without the enhancement', async ({ page }) => {
  await page.route('**/js/homepage.js', route => route.abort());
  await page.goto(origin + '/da/');
  await expect(page.locator('#hero img')).toBeVisible();
  await expect(page.locator('.minimum-product-card:visible h3 a')).toHaveCount(4);
  await expect(page.locator('#contact .button').first()).toHaveAttribute('href', '/da/contact/');
});

test('the product picker is in place before the browser restores the story position', async ({ page }) => {
  await page.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => {
      window.pickerReady = Boolean(document.querySelector('.journey-picker[data-product] .shipment-choices'));
    });
  });
  await page.goto(origin + '/#undervejs');
  expect(await page.evaluate(() => window.pickerReady)).toBe(true);
  await expect(page.locator('#undervejs h2')).toBeInViewport();
});

// The old /research/ address leads to /#products, so visitors and the live Lighthouse check land below the top.
test('the page stays still when a link lands on a section further down', async ({ page }) => {
  await page.addInitScript(() => {
    window.moved = 0;
    new PerformanceObserver(list => {
      for (const shift of list.getEntries()) if (!shift.hadRecentInput) window.moved += shift.value;
    }).observe({ type: 'layout-shift', buffered: true });
  });
  // A slow script gives the browser time to paint the unfinished page first, if it is allowed to.
  await page.route('**/js/homepage.js', async route => {
    await new Promise(resolve => setTimeout(resolve, 300));
    await route.continue();
  });
  for (const [width, height] of [[1350, 940], [390, 844]]) {
    await page.setViewportSize({ width, height });
    for (const path of ['/#products', '/#roady', '/da/#demo', '/da/#contact']) {
      await page.goto('about:blank');
      await page.goto(origin + path);
      await expect(page.locator('.shipment-receipt')).toBeAttached();
      await page.evaluate(() => document.fonts.ready.then(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))));
      // 0.1 is the limit for a good score in Google's Core Web Vitals.
      expect(await page.evaluate(() => window.moved), width + ' ' + path).toBeLessThan(0.1);
    }
  }
});
