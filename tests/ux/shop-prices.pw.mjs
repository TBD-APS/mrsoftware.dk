import { test, expect } from '@playwright/test';
import { startSite } from '../../tools/ux-site.mjs';
import { prepareContext } from './fixtures.mjs';

for (const language of ['da', 'en']) {
  test(`${language}: Workslip plans reach the public enquiry form without the private shop`, async ({ page, context }, testInfo) => {
    const app = await startSite();
    const shopRequests = [];
    page.on('request', request => {
      if (/^shop\./.test(new URL(request.url()).hostname)) shopRequests.push(request.url());
    });
    try {
      await prepareContext(context, app.base);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      const base = app.base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk') + (language === 'da' ? 'da/' : '');
      const quoteHref = plan => new URL(`contact/?pakke=workslip-${plan.toLowerCase()}#book-demo-workslip`, base);
      const interest = plan => (language === 'da' ? 'Jeg er interesseret i Workslip ' : 'I am interested in Workslip ') + plan + '.';
      const label = language === 'da' ? 'Tal med os om ' : 'Talk to us about ';
      const note = language === 'da'
        ? 'Kontakt os for månedsprisen. Opsætning aftales særskilt.'
        : 'Contact us for the monthly price. Setup is quoted separately.';
      const shopLinks = 'a[href*="shop.mrsoftware.dk"], a[href*="//shop."]';
      const quoteButton = plan => page.getByRole('link', { name: label + plan, exact: true });

      await page.goto(base);
      await expect(quoteButton('Drift')).toHaveCount(2);
      for (const link of await quoteButton('Drift').all()) {
        await expect(link).toHaveAttribute('href', quoteHref('Drift').pathname + quoteHref('Drift').search + quoteHref('Drift').hash);
      }
      await expect(page.locator('.hero .shop-offer-note')).toHaveText(note);
      await expect(page.locator(shopLinks)).toHaveCount(0);

      await page.goto(base + 'products/workslip/#prices');
      const plans = page.locator('#prices');
      await expect(plans.locator('.shop-offer-note')).toHaveText(note);
      await expect(plans.locator('[data-shop-amount]')).toHaveCount(0);
      await expect(plans.locator(shopLinks)).toHaveCount(0);
      for (const plan of ['Core', 'Drift', 'Complete']) {
        const link = quoteButton(plan);
        const href = quoteHref(plan);
        await expect(link).toHaveAttribute('href', href.pathname + href.search + href.hash);
        if (testInfo.project.name === 'phone') {
          await expect(link).toBeVisible();
          const box = await link.boundingBox();
          expect(box, `${plan} button has no box on phone`).not.toBeNull();
          expect(box.height).toBeGreaterThanOrEqual(44);
        }
      }
      await quoteButton('Complete').click();
      await expect(page).toHaveURL(quoteHref('Complete').href);
      await expect(page.locator('#book-demo-form')).toBeVisible();
      await expect(page.locator('#book-product')).toHaveValue('workslip');
      await expect(page.locator('#book-message')).toHaveValue(interest('Complete'));

      // Inherited property names are not plans and must not prefill the message.
      await page.goto(new URL('contact/?pakke=toString#book-demo-workslip', base).href);
      await expect(page.locator('#book-product')).toHaveValue('workslip');
      await expect(page.locator('#book-message')).toHaveValue('');

      await page.goto(base + 'products/shippy/');
      await expect(page.locator(shopLinks)).toHaveCount(0);
      // Let late requests (timers, lazy scripts) dispatch before asserting none went to the shop.
      await page.waitForLoadState('networkidle');
      expect(shopRequests).toEqual([]);
    } finally {
      await app.close();
    }
  });
}
