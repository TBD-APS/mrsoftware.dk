import { test, expect } from './fixtures.mjs';
import { startSite } from '../../tools/ux-site.mjs';

for (const product of ['workslip', 'tradey', 'shippy']) {
  test(`mini-demo opens the real ${product} example without a booking or sign-in`, async ({ page, context, app }) => {
    const company = await startSite();
    const base = company.base.replace('dashboard.mrsoftware.dk', '127.0.0.1');
    const origins = new Set([new URL(base).origin, new URL(app.base).origin]);
    try {
      await context.route('**/*', route => origins.has(new URL(route.request().url()).origin) ? route.continue() : route.abort());
      await page.route(url => url.origin === new URL(base).origin && /^\/demos(?:\/|$)/.test(url.pathname), async route => {
        const response = await route.fetch({ maxRedirects: 0 });
        expect(response.status()).toBe(307);
        const target = new URL(response.headers().location);
        expect(target.origin).toBe('https://demos.mrsoftware.dk');
        await route.fulfill({ response, headers: { ...response.headers(), location: new URL(target.pathname, app.base).href } });
      });
      await page.goto(base);
      await page.locator('.hero-demo-link').getByRole('link').click();
      const viewer = page.locator('[data-mini-demo]');
      await expect(viewer).toHaveAttribute('data-enhanced', '');
      await viewer.locator(`input[value="${product}"]`).check();
      await viewer.getByRole('button', { name: 'See what changes', exact: true }).click();
      await viewer.locator(`[data-related-from="mini-${product}"]`).getByRole('link').click();
      await expect(page).toHaveURL(new RegExp(`^${app.base}${product}/`));
      if (product === 'workslip') {
        await page.getByLabel('Water supply checked').check();
        await page.getByLabel('Connections tested').check();
        await page.getByLabel('Minutes worked').fill('30');
        await page.getByRole('button', { name: 'Save time', exact: true }).click();
        await expect(page.locator('#scenario-result')).toHaveText('30 minutes recorded · 2/2 checks complete');
      } else if (product === 'tradey') {
        await page.getByRole('button', { name: 'Approve offer', exact: true }).click();
        await expect(page).toHaveURL(app.base + 'tradey/orders/order-1048/');
        await expect(page.locator('#scenario-result')).toContainText('Order created');
      } else {
        await page.getByLabel('Received by').fill('Demo Receiver');
        await page.getByRole('button', { name: 'Complete delivery', exact: true }).click();
        await expect(page.locator('#scenario-result')).toContainText('Delivered to Demo Receiver');
      }
    } finally { await company.close(); }
  });
}
