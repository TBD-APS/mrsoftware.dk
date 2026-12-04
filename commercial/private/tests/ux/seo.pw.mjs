import { test, expect } from '@playwright/test';
import { startCommercialSite } from '../../../../tests/helpers/commercial-http.mjs';

test('SEO is privately discoverable and reads the CSV without uploading or retaining it', async ({ page }, testInfo) => {
  const app = await startCommercialSite();
  try {
    await page.goto(app.privateBase + 'backoffice/');
    const nav = page.getByRole('navigation', { name: 'Sales navigation' });
    if (testInfo.project.name === 'phone') await nav.getByRole('button', { name: 'More' }).click();
    await nav.getByRole('link', { name: 'SEO', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'SEO og søgesynlighed' })).toBeVisible();
    await expect(page.locator('meta[name=robots]')).toHaveAttribute('content', /noindex/);
    const writes = [];
    page.on('request', request => { if (!['GET', 'HEAD'].includes(request.method())) writes.push(request.method()); });
    const card = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Workslip', exact: true }) });
    await expect(card).toContainText('Ikke målt');
    await page.getByLabel('Periodens sidste dato (inklusive)').fill('2026-12-01');
    await page.getByLabel('CSV med sider, klik og visninger').setInputFiles({
      name: 'Pages.csv', mimeType: 'text/csv',
      buffer: Buffer.from('Top pages,Clicks,Impressions,CTR,Position\nhttps://mrsoftware.dk/da/products/workslip/,0,180,0%,13'),
    });
    await page.getByRole('button', { name: 'Indlæs Google-tal' }).click();
    await expect(page.locator('#seo-status')).toContainText('1 af 4 sider i filen');
    await expect(card.locator('[data-seo-metric=clicks]')).toHaveText('0');
    await expect(card.locator('[data-seo-metric=impressions]')).toHaveText('180');
    await expect(page.getByText('Ikke i eksporten')).toHaveCount(6);
    expect(writes).toEqual([]);
    await page.reload();
    await expect(card).toContainText('Ikke målt');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(testInfo.project.use.viewport.width);
    expect((await page.request.get(app.base + 'backoffice/seo/')).status()).toBe(404);
  } finally { await app.close(); }
});

test('SEO returns no HTML to a signed-out visitor on the private host', async ({ request }) => {
  const app = await startCommercialSite({ verifyIdentity: async () => null });
  try {
    const response = await request.get(app.privateBase + 'backoffice/seo/');
    expect(response.status()).toBe(401);
    expect(await response.text()).not.toContain('SEO og søgesynlighed');
  } finally { await app.close(); }
});

test('Analytics Space shows a saved report and answers in Danish on desktop and phone', async ({ page }) => {
  const app = await startCommercialSite();
  try {
    await app.db.prepare('INSERT INTO seo_search_metrics(period_start,period_end,scope,subject,clicks,impressions) VALUES (?,?,?,?,?,?)')
      .bind('2026-01-03','2026-01-11','page','https://mrsoftware.dk/da/products/shippy/',0,17).run();
    await page.goto(app.privateBase + 'backoffice/seo/');
    const space = page.locator('#analytics-space');
    await expect(space.getByRole('row').filter({ hasText: 'Shippy på dansk' })).toContainText('17');
    await space.getByLabel('Dit spørgsmål').fill('Hvor mange visninger fik Shippy på dansk?');
    await space.getByRole('button', { name: 'Spørg', exact: true }).click();
    await expect(space.locator('#analytics-answer')).toContainText('17 visninger');
    await expect(space.locator('#analytics-answer')).toContainText('Google Search Console');
    await space.getByText('Brug stemmen', { exact: true }).click();
    await expect(space.getByRole('button', { name: 'Aktivér mikrofon' })).toBeEnabled();
    await page.reload();
    await expect(space.getByRole('row').filter({hasText:'Shippy på dansk'})).toContainText('17');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize().width);
    expect((await page.request.get(app.base + 'backoffice/analytics-runtime/dictation-worker.mjs')).status()).toBe(404);
  } finally { await app.close(); }
});
