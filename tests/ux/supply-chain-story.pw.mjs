import { test, expect } from '@playwright/test';
import { startSite } from '../../tools/ux-site.mjs';
import { prepareContext } from './fixtures.mjs';

const publicBase = app => app.base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk');
const steps = ['request', 'offer', 'order', 'transport', 'field'];

for (const locale of ['', 'da/']) {
  test(`The visual supply-chain story works with pointer and keyboard (/${locale})`, async ({ page, context }, testInfo) => {
    const app = await startSite();
    const errors = [];
    const missing = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('response', response => { if (response.status() === 404) missing.push(response.url()); });
    try {
      await prepareContext(context, app.base);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(publicBase(app) + locale);
      const story = page.locator('#supply-chain-story');
      await expect(story).toHaveAttribute('data-story-ready', '');
      const buttons = story.locator('button[data-story-step]');
      await expect(buttons).toHaveCount(5);
      await expect(story.locator('[data-story-panel]:visible')).toHaveCount(1);
      await expect(buttons.first()).toHaveAttribute('aria-pressed', 'true');

      for (const step of steps) {
        const button = story.locator(`button[data-story-step="${step}"]`);
        await button.click();
        await expect(button).toHaveAttribute('aria-pressed', 'true');
        await expect(story.locator(`[data-story-panel="${step}"]`)).toBeVisible();
        await expect(story.locator('[data-story-panel]:visible')).toHaveCount(1);
      }

      await buttons.first().focus();
      await page.keyboard.press('ArrowRight');
      await expect(buttons.nth(1)).toBeFocused();
      await expect(story.locator('#story-offer')).toBeVisible();
      await page.keyboard.press('End');
      await expect(buttons.last()).toBeFocused();
      await expect(story.locator('#story-field')).toBeVisible();
      await page.keyboard.press('Home');
      await expect(buttons.first()).toBeFocused();
      await expect(story.locator('#story-request')).toBeVisible();

      for (const width of [375, 768, 1024, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${width}px has no horizontal overflow`).toBeLessThanOrEqual(1);
        const target = await buttons.first().boundingBox();
        expect(target.height).toBeGreaterThanOrEqual(44);
      }
      await page.setViewportSize(testInfo.project.name === 'phone' ? { width: 390, height: 844 } : { width: 1440, height: 900 });
      await story.scrollIntoViewIfNeeded();
      await testInfo.attach(`supply-chain-story-${locale || 'en'}-${testInfo.project.name}`, {
        body: await story.screenshot(),
        contentType: 'image/png',
      });
      expect(errors).toEqual([]);
      expect(missing).toEqual([]);
    } finally { await app.close(); }
  });
}

test('Every story panel remains readable without JavaScript', async ({ browser, page }) => {
  const app = await startSite();
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: page.viewportSize() });
  try {
    await prepareContext(context, app.base);
    const visitor = await context.newPage();
    await visitor.goto(publicBase(app));
    const story = visitor.locator('#supply-chain-story');
    await expect(story.locator('button[data-story-step]')).toHaveCount(0);
    await expect(story.locator('[data-story-panel]:visible')).toHaveCount(5);
    await expect(story).not.toHaveAttribute('data-story-ready');
  } finally { await context.close(); await app.close(); }
});
