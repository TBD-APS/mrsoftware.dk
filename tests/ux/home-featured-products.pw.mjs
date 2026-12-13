import { test, expect } from '@playwright/test';
import { startSite } from '../../tools/ux-site.mjs';
import { prepareContext } from './fixtures.mjs';

const products = [
  ['Tradey', 'tradey'],
  ['Shippy', 'shippy'],
  ['Producey', 'producey'],
  ['Roady', 'roady'],
];

for (const { locale, label, platformLabel, statuses } of [
  {
    locale: '', label: 'Explore our supply chain software', platformLabel: 'More from MR Software',
    statuses: ['In development', 'In development', 'Platform service', 'Private workspace'],
  },
  {
    locale: '/da', label: 'Se vores software til forsyningskæden', platformLabel: 'Mere fra MR Software',
    statuses: ['Under udvikling', 'Under udvikling', 'Fælles platformstjeneste', 'Privat arbejdsrum'],
  },
]) {
  test(`${locale || 'en'} front-page products distinguish public pages and other tools without checkout`, async ({ page, context }) => {
    const app = await startSite();
    const commercialRequests = [];
    page.on('request', request => {
      const host = new URL(request.url()).hostname;
      if (host === 'shop.mrsoftware.dk' || host === 'stripe.com' || host.endsWith('.stripe.com')) commercialRequests.push(host);
    });
    try {
      await prepareContext(context, app.base);
      const base = app.base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk');
      await page.goto(new URL(locale + '/', base).href);
      const featured = page.getByRole('navigation', { name: label });
      await expect(featured).toBeVisible();
      await expect(featured.getByRole('link')).toHaveCount(products.length);
      for (const [name, slug] of products) {
        const link = featured.getByRole('link', { name: new RegExp(`^${name} `) });
        await expect(link).toHaveAttribute('href', `${locale}/products/${slug}/`);
        const box = await link.boundingBox();
        expect(box?.height).toBeGreaterThanOrEqual(44);
      }
      const platform = page.getByRole('region', { name: platformLabel });
      await expect(platform).toBeVisible();
      const cards = platform.getByRole('listitem');
      await expect(cards).toHaveCount(4);
      for (const [index, product] of ['Chatty', 'Markety', 'Authy', 'Filey'].entries()) {
        const card = cards.nth(index);
        await expect(card.getByText(product, { exact: true })).toBeVisible();
        await expect(card.getByText(statuses[index], { exact: true })).toBeVisible();
      }
      await expect(platform.getByRole('link')).toHaveCount(0);
      await expect(platform.getByRole('button')).toHaveCount(0);
      expect(await platform.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
      await expect(page.locator('stripe-pricing-table')).toHaveCount(0);
      await expect(page.locator('script[src*="stripe.com/v3/pricing-table"]')).toHaveCount(0);
      expect(await featured.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
      await featured.getByRole('link', { name: /^Roady / }).click();
      await expect(page).toHaveURL(new URL(locale + '/products/roady/', base).href);
      expect(commercialRequests).toEqual([]);
    } finally {
      await app.close();
    }
  });
}
