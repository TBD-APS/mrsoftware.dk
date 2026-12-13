import { test, expect } from '@playwright/test';
import { startSite } from '../../tools/ux-site.mjs';
import { prepareContext } from './fixtures.mjs';

const shop = 'https://shop.mrsoftware.dk/api/v1/shop/mr-software/catalog';
const prices = {
  site: 'mr-software',
  currency: 'DKK',
  vatRateBp: 2500,
  priceBasis: 'excluding_vat',
  featuredId: 'workslip-drift',
  items: [
    { id: 'workslip-core', product: 'workslip', name: 'Core', checkoutMode: 'card', netMinor: 89900, vatMinor: 22475, grossMinor: 112375 },
    { id: 'workslip-drift', product: 'workslip', name: 'Drift', checkoutMode: 'card', netMinor: 189600, vatMinor: 47400, grossMinor: 237000 },
    { id: 'workslip-complete', product: 'workslip', name: 'Complete', checkoutMode: 'card', netMinor: 244400, vatMinor: 61100, grossMinor: 305500 },
  ],
};

const driftShop = 'https://shop.mrsoftware.dk/shop/mr-software/?pakke=workslip-drift';

async function open(page, context) {
  const app = await startSite();
  await prepareContext(context, app.base);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  return app;
}

test('the homepage and Workslip page show the shop net prices', async ({ page, context }, testInfo) => {
  const app = await open(page, context);
  try {
    await page.route(shop, route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(prices) }));
    const base = app.base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk');
    await page.goto(base + 'da/');
    await expect(page.locator('.hero [data-shop-amount="workslip-drift"]')).toHaveText('1.896 kr.');
    await expect(page.locator('#results [data-shop-amount="workslip-drift"]')).toHaveText('1.896 kr.');
    await expect(page.locator('body')).not.toContainText('2.370');
    await expect(page.locator('.hero .hero-actions a')).toHaveCount(2);
    await expect(page.locator('.hero .button-primary').first()).toHaveText('Bed om en gennemgang');
    const buy = page.getByRole('link', { name: 'Køb Drift' });
    await expect(buy).toHaveCount(2);
    await expect(buy.first()).toHaveAttribute('href', driftShop);
    await expect(page.locator('.hero [data-shop-prices]')).toHaveAttribute('aria-busy', 'false');
    if (testInfo.project.name === 'phone') {
      const box = await buy.first().boundingBox();
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    }

    await page.goto(base + 'da/products/workslip/#prices');
    await expect(page.locator('#workslip-prices-heading')).toBeInViewport();
    await expect(page.locator('[data-shop-amount="workslip-core"]')).toHaveText('899 kr.');
    await expect(page.locator('[data-shop-amount="workslip-drift"]')).toHaveText('1.896 kr.');
    await expect(page.locator('[data-shop-amount="workslip-complete"]')).toHaveText('2.444 kr.');
    await expect(page.getByRole('link', { name: 'Køb Core' })).toHaveAttribute('href', 'https://shop.mrsoftware.dk/shop/mr-software/?pakke=workslip-core');
    await expect(page.getByRole('link', { name: 'Køb Drift' })).toHaveAttribute('href', driftShop);
    await expect(page.getByRole('link', { name: 'Køb Complete' })).toHaveAttribute('href', 'https://shop.mrsoftware.dk/shop/mr-software/?pakke=workslip-complete');
    await expect(page.locator('#prices [data-shop-prices]')).toHaveAttribute('aria-busy', 'false');
    await expect(page.locator('#prices')).not.toContainText('2.370');
    if (testInfo.project.name === 'phone') {
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
      for (const name of ['Køb Core', 'Køb Drift', 'Køb Complete']) {
        const box = await page.getByRole('link', { name }).boundingBox();
        expect(box.height).toBeGreaterThanOrEqual(44);
      }
    }

    await page.goto(base);
    await expect(page.locator('.hero [data-shop-amount="workslip-drift"]')).toHaveText('DKK 1,896');
    await expect(page.getByRole('link', { name: 'Buy Drift' }).first()).toHaveAttribute('href', driftShop);
    await page.goto(base + 'products/tradey/');
    await expect(page.locator('a[href*="shop.mrsoftware.dk"]')).toHaveCount(0);
    await page.goto(base + 'products/shippy/');
    await expect(page.locator('a[href*="shop.mrsoftware.dk"]')).toHaveCount(0);
    await expect(page.locator('body')).toContainText('DKK 95,000');
  } finally {
    await app.close();
  }
});

test('a shop that does not answer leaves the price empty', async ({ page, context }) => {
  const app = await open(page, context);
  try {
    await page.route(shop, route => route.fulfill({ status: 503, contentType: 'text/plain', body: 'no' }));
    const base = app.base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk');
    await page.goto(base + 'da/');
    await expect(page.locator('.hero [data-shop-prices]')).toHaveAttribute('aria-busy', 'false');
    await expect(page.locator('.hero [data-shop-amount="workslip-drift"]')).toHaveText('');
    await expect(page.getByText('Shoppen svarede ikke. Prisen står på næste side.').first()).toBeVisible();
    await expect(page.locator('.hero')).not.toContainText('1.896');
    await expect(page.locator('.hero')).not.toContainText('1896');
    await expect(page.getByRole('link', { name: 'Køb Drift' }).first()).toBeVisible();
  } finally {
    await app.close();
  }
});

test('the shown amount follows the shop list', async ({ page, context }) => {
  const app = await open(page, context);
  try {
    const changed = structuredClone(prices);
    changed.items[1] = { ...changed.items[1], netMinor: 10000, vatMinor: 2500, grossMinor: 12500 };
    await page.route(shop, route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(changed) }));
    const base = app.base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk');
    await page.goto(base + 'da/');
    await expect(page.locator('.hero [data-shop-amount="workslip-drift"]')).toHaveText('100 kr.');
    await expect(page.locator('.hero')).not.toContainText('1.896');
  } finally {
    await app.close();
  }
});
