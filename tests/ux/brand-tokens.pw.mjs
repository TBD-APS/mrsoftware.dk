import { test, expect } from '@playwright/test';
import { startSite } from '../../tools/ux-site.mjs';
import { prepareContext } from './fixtures.mjs';

test('only home opts into the pilot palette and a customer theme wins', async ({ page, context }) => {
  const app = await startSite();
  try {
    await prepareContext(context, app.base);
    const origin = app.base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk');
    for (const route of ['/demo/', '/da/demo/']) {
      await page.goto(new URL(route, origin).href);
      await expect(page.locator('html')).not.toHaveAttribute('data-mr-design', 'v05');
      await expect.poll(() => page.locator('html').evaluate(el =>
        getComputedStyle(el).getPropertyValue('--accent').trim().toLowerCase())).toBe('#8a1c2c');
    }
    for (const route of ['/', '/da/']) {
      await page.goto(new URL(route, origin).href);
      const root = page.locator('html');
      const marks = page.locator('.site-header .brand-logo, .site-footer .brand-logo');
      await expect(marks).toHaveCount(2);
      const accent = () => root.evaluate(el => getComputedStyle(el).getPropertyValue('--accent').trim().toLowerCase());
      await expect.poll(accent).toBe('#c60018');
      for (const mark of await marks.all()) await expect(mark).toHaveCSS('content', 'normal');
      // Synthetic fixture: the live pages have no customer theme enabled.
      await page.addStyleTag({ content:
        ':root[data-brand="brand-fixture"] { --accent: #174E68; --brand-logo: url("/assets/images/brand/mr-mark.svg"); }',
      });
      await root.evaluate(el => { el.dataset.brand = 'brand-fixture'; });
      await expect.poll(accent).toBe('#174e68');
      await expect.poll(() => root.evaluate(el =>
        getComputedStyle(el).getPropertyValue('--ink').trim().toLowerCase())).toBe('#211d1e');
      for (const mark of await marks.all()) {
        await expect(mark).toBeVisible();
        await expect(mark).toHaveCSS('content', /url\(.*\/assets\/images\/brand\/mr-mark\.svg/);
      }
      await expect(page.locator('.site-header .brand a')).toHaveAttribute('href', route);
    }
  } finally { await app.close(); }
});
