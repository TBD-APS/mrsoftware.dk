import { test, expect } from '@playwright/test';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { packageAzurePublic } from '../../tools/package-azure-public.mjs';
import { createAzurePublicOrigin } from '../../tools/azure-public-origin.mjs';

const cases = {
  en: { prefix: '/', open: 'Try Roady live', take: 'Acknowledge delay', confirmation: 'Revised pickup confirmed', resolve: 'Resolve exception', reset: 'Start over', initial: /pickup delayed/i, finished: /15:30 pickup confirmed/i },
  da: { prefix: '/da/', open: 'Prøv Roady live', take: 'Tag sagen', confirmation: 'Den nye afhentningstid er bekræftet', resolve: 'Luk afvigelsen', reset: 'Start forfra', initial: /afhentning forsinket/i, finished: /afhentning kl\. 15\.30 bekræftet/i },
};

for (const [language, copy] of Object.entries(cases)) test(`Roady is a working anonymous demo in the native Azure bundle (${language})`, async ({ page, context }) => {
  const root = await mkdtemp(join(tmpdir(), 'roady-public-'));
  const bundle = join(root, 'public');
  let server;
  try {
    await packageAzurePublic(bundle);
    server = createAzurePublicOrigin(bundle);
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const base = `http://127.0.0.1:${server.address().port}`;
    const writes = [];
    const failedDemoRequests = [];
    page.on('request', request => { if (!['GET', 'HEAD'].includes(request.method())) writes.push(request.url()); });
    await context.route('**/*', route => {
      if (new URL(route.request().url()).origin === base) return route.continue();
      return route.abort();
    });
    page.on('response', r => { if (r.url().includes('roady-live') && r.status() >= 400) failedDemoRequests.push(r.url()); });

    await page.goto(`${base}${copy.prefix}`);
    await expect(page.locator('.commercial-entrypoints').getByRole('link', { name: copy.open, exact: true })).toHaveAttribute('href', `${copy.prefix}demo/roady-live/`);
    await page.goto(`${base}${copy.prefix}products/roady/`);
    await expect(page.locator('.hero-actions').getByRole('link', { name: copy.open, exact: true })).toHaveAttribute('href', `${copy.prefix}demo/roady-live/`);
    await page.goto(`${base}${copy.prefix}demo/`);
    await expect(page.locator('.demo-grid h2', { hasText: 'Workslip' })).toHaveCount(0);
    await expect(page.locator('#try-workslip')).toHaveCount(0);
    await page.locator('.hero-actions').getByRole('link', { name: copy.open, exact: true }).click();
    await expect(page).toHaveURL(`${base}${copy.prefix}demo/roady-live/`);
    await expect(page.locator('[data-roady-result] [data-roady-phase]:visible')).toContainText(copy.initial);
    await expect(page.getByRole('button', { name: copy.resolve })).toHaveCount(0);
    await page.getByRole('button', { name: copy.take }).click();
    await expect(page.locator('[data-roady-result]')).toBeFocused();
    await page.getByRole('button', { name: copy.resolve }).click();
    await expect(page.locator('[data-roady-result] [data-roady-phase]:visible')).not.toContainText(copy.finished);
    await page.getByRole('checkbox', { name: copy.confirmation }).check();
    await page.getByRole('button', { name: copy.resolve }).click();
    await expect(page.locator('[data-roady-result] [data-roady-phase]:visible')).toContainText(copy.finished);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    await page.getByRole('button', { name: copy.reset }).click();
    await expect(page.locator('[data-roady-result] [data-roady-phase]:visible')).toContainText(copy.initial);
    expect(writes).toEqual([]);
    expect(failedDemoRequests).toEqual([]);
    // Workslip is a customer story now: its old demo address points there, and the
    // redirect is not followed so the test never reaches the production host.
    const retired = await page.request.get(`${base}${copy.prefix}demo/workslip/`, { maxRedirects: 0 });
    expect(retired.status()).toBe(301);
    expect(retired.headers().location).toBe(`https://mrsoftware.dk${copy.prefix}stories/the-job/`);
  } finally {
    if (server) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
    await rm(root, { force: true, recursive: true });
  }
});
