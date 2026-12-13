import { test, expect } from '@playwright/test';
import { startSite } from '../../tools/ux-site.mjs';
import { prepareContext } from './fixtures.mjs';

for (const language of ['da', 'en']) {
  test(`${language}: Workslip plans reach the public enquiry form without the private shop`, async ({ page, context }, testInfo) => {
    const app = await startSite();
    const shopRequests = [];
    page.on('request', request => {
      if (new URL(request.url()).hostname === 'shop.mrsoftware.dk') shopRequests.push(request.url());
    });
    try {
      await prepareContext(context, app.base);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      const base = app.base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk') + (language === 'da' ? 'da/' : '');
      const quoteUrl = new URL('contact/#book-demo-workslip', base);
      const label = language === 'da' ? 'Tal med os om ' : 'Talk to us about ';
      const note = language === 'da'
        ? 'Kontakt os for månedsprisen. Opsætning aftales særskilt.'
        : 'Contact us for the monthly price. Setup is quoted separately.';
      const quoteButton = plan => page.getByRole('link', { name: label + plan, exact: true });

      await page.goto(base);
      await expect(quoteButton('Drift')).toHaveCount(2);
      for (const link of await quoteButton('Drift').all()) {
        await expect(link).toHaveAttribute('href', quoteUrl.pathname + quoteUrl.hash);
      }
      await expect(page.locator('.hero .shop-offer-note')).toHaveText(note);

      await page.goto(base + 'products/workslip/#prices');
      const plans = page.locator('#prices');
      await expect(plans.locator('.shop-offer-note')).toHaveText(note);
      await expect(plans.locator('[data-shop-amount]')).toHaveCount(0);
      for (const plan of ['Core', 'Drift', 'Complete']) {
        const link = quoteButton(plan);
        await expect(link).toHaveAttribute('href', quoteUrl.pathname + quoteUrl.hash);
        if (testInfo.project.name === 'phone') expect((await link.boundingBox()).height).toBeGreaterThanOrEqual(44);
      }
      await quoteButton('Drift').click();
      await expect(page).toHaveURL(quoteUrl.href);
      await expect(page.locator('#book-demo-form')).toBeVisible();
      await expect(page.locator('#book-product')).toHaveValue('workslip');

      await page.goto(base + 'products/shippy/');
      await expect(page.locator('a[href*="shop.mrsoftware.dk"]')).toHaveCount(0);
      expect(shopRequests).toEqual([]);
    } finally {
      await app.close();
    }
  });
}
