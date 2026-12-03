import { test, expect } from '@playwright/test';
import { startSite } from '../../tools/ux-site.mjs';
import { prepareContext } from './fixtures.mjs';

for (const language of ['en', 'da']) {
  test(`Product and company journeys follow the same design and links (${language})`, async ({ page, context }) => {
    const app = await startSite();
    const prefix = language === 'da' ? 'da/' : '';
    const base = app.base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk') + prefix;
    try {
      await prepareContext(context, app.base);
      await page.goto(base);
      await expect(page.locator('.company-jump-links a[href="#foundation"]')).toHaveText(language === 'da' ? 'Hvorfor vælge os?' : 'Why work with us?');
      await expect(page.locator('.company-jump-links a[href="#who"]')).toHaveText(language === 'da' ? 'Mød Rasmus og William' : 'Meet Rasmus and William');
      await expect(page.locator('#foundation h2')).toBeVisible();
      await expect(page.locator('#who h2')).toBeVisible();
      await expect(page.locator('.site-footer [data-link-list-from="use-cases"] a').filter({ hasText: /^Roady$/ })).toHaveAttribute('href', '/' + prefix + 'products/roady/');
      if (language === 'da') await expect(page.locator('#main-nav a[href$="#solutions"]').first()).toHaveText('Løsninger');
      for (const path of ['products/tradey/', 'demo/']) {
        await page.goto(base + path);
        await expect(page.locator('h1')).toHaveCSS('font-family', /Space Grotesk/);
        await expect(page.locator('main a[href*="kimi.page"]')).toHaveCount(0);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
      }
    } finally { await app.close(); }
  });
}
