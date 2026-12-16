import { test, expect } from '@playwright/test';
import { startSite } from '../../tools/ux-site.mjs';
import { prepareContext } from './fixtures.mjs';

const token = (page, property) => page.locator('html').evaluate((node, name) =>
  getComputedStyle(node).getPropertyValue(name).trim().toLowerCase(), property);

for (const locale of ['en', 'da']) {
  test('website design pilot keeps brand and navigation scoped (' + locale + ')', async ({ page, context }) => {
    const app = await startSite();
    try {
      await prepareContext(context, app.base);
      const base = app.base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk') + (locale === 'da' ? 'da/' : '');
      await page.goto(base);
      await expect(page.locator('html')).toHaveAttribute('data-mr-design', 'v05');
      for (const [name, value] of Object.entries({
        '--paper': '#ffffff', '--ink': '#000000', '--accent': '#c60018',
        '--mr-kind-nav': '#0057d8', '--mr-kind-buy': '#007a36',
      })) expect(await token(page, name)).toBe(value);
      const home = page.locator('.site-header .brand a');
      await expect(home).toHaveAttribute('aria-current', 'page');
      const cta = page.locator('[data-cms-id="cms_yatv9vd9"]');
      await expect(cta).toHaveAttribute('href', (locale === 'da' ? '/da' : '') + '/contact/#book-demo');
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await expect(cta).toHaveCSS('transition-duration', '0s');
      await page.goto(base + 'demo/');
      await expect(page.locator('html')).not.toHaveAttribute('data-mr-design', 'v05');
    } finally { await app.close(); }
  });
}
