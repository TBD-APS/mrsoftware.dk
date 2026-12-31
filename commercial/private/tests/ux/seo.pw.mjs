import { test, expect } from '@playwright/test';
import { startCommercialSite } from '../../../../tests/helpers/commercial-http.mjs';

test('SEO is privately discoverable and reads the CSV without uploading or retaining it', async ({ page }, testInfo) => {
  const app = await startCommercialSite();
  try {
    await page.goto(app.privateBase + 'backoffice/');
    const nav = page.getByRole('navigation', { name: 'Backoffice' });
    if (testInfo.project.name === 'phone') await nav.getByRole('button', { name: 'More' }).click();
    await nav.getByRole('link', { name: 'SEO', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'SEO og søgesynlighed' })).toBeVisible();
    await expect(page.locator('meta[name=robots]')).toHaveAttribute('content', /noindex/);
    const writes = [];
    page.on('request', request => { if (!['GET', 'HEAD'].includes(request.method())) writes.push(request.method()); });
    const card = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Shippy', exact: true }) });
    await expect(card).toContainText('Ikke målt');
    await page.getByLabel('Periodens sidste dato (inklusive)').fill('2026-12-01');
    await page.getByLabel('CSV med sider, klik og visninger').setInputFiles({
      name: 'Pages.csv', mimeType: 'text/csv',
      buffer: Buffer.from('Top pages,Clicks,Impressions,CTR,Position\nhttps://mrsoftware.dk/da/products/shippy/,0,180,0%,13'),
    });
    await page.getByRole('button', { name: 'Indlæs Google-tal' }).click();
    await expect(page.locator('#seo-status')).toContainText('1 af 3 sider i filen');
    await expect(card.locator('[data-seo-metric=clicks]')).toHaveText('0');
    await expect(card.locator('[data-seo-metric=impressions]')).toHaveText('180');
    await expect(page.getByText('Ikke i eksporten')).toHaveCount(4);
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
    await expect(space.locator('#analytics-trend-rows tr')).toHaveCount(1);
    await expect(space.locator('#analytics-trend-note')).toContainText('kun gemt én periode');
    await expect(space.locator('#analytics-trend-note')).toContainText('Udgivelsesdagene kunne ikke hentes fra CMS’et');
    await space.getByText('Brug stemmen', { exact: true }).click();
    await expect(space.getByRole('button', { name: 'Aktivér mikrofon' })).toBeEnabled();
    await page.reload();
    await expect(space.getByRole('row').filter({hasText:'Shippy på dansk'})).toContainText('17');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize().width);
    expect((await page.request.get(app.base + 'backoffice/analytics-runtime/dictation-worker.mjs')).status()).toBe(404);
  } finally { await app.close(); }
});

test('a loaded export is saved as a period and the page trend marks when its text was published', async ({ page }, testInfo) => {
  const app = await startCommercialSite();
  try {
    const day = offset => new Date(Date.now() - offset * 86400000).toISOString().slice(0, 10);
    const shippy = 'https://mrsoftware.dk/da/products/shippy/';
    await app.db.prepare('INSERT INTO seo_search_metrics(period_start,period_end,scope,subject,clicks,impressions) VALUES (?,?,?,?,?,?)')
      .bind(day(60), day(33), 'page', shippy, 1, 40).run();
    const sent = [];
    await page.route('**/api/cms/v1/activity', route => {
      sent.push(route.request().postDataJSON());
      // Newest first and cut off, as the operation answers when the website has more than 200 actions.
      return route.fulfill({ json: { truncated: true, events: [
        { entry: 'product-roady-page', action: 'publish', revision: 'r1', at: day(10) + 'T09:30:00.000Z', reason: null, email: null, account: 'abcd' },
        { entry: 'product-shippy-page', action: 'publish', revision: 'r2', at: day(20) + 'T09:30:00.000Z', reason: null, email: null, account: 'abcd' },
        { entry: 'product-shippy-page', action: 'draft', revision: 'r2', at: day(21) + 'T09:30:00.000Z', reason: null, email: null, account: 'abcd' },
      ] } });
    });
    await page.goto(app.privateBase + 'backoffice/seo/');
    const space = page.locator('#analytics-space'), save = page.getByRole('button', { name: 'Gem perioden' });
    await expect(space.locator('#analytics-trend-rows tr')).toHaveCount(2);
    await expect(save).toBeHidden();
    await page.getByLabel('Periodens sidste dato (inklusive)').fill(day(5));
    await page.getByLabel('CSV med sider, klik og visninger').setInputFiles({
      name: 'Pages.csv', mimeType: 'text/csv',
      buffer: Buffer.from('Top pages,Clicks,Impressions,CTR,Position\n' + shippy + ',9,180,5%,13.5\nhttps://mrsoftware.dk/products/roady/,0,12,0%,40\nhttps://mrsoftware.dk/not-a-page/,5,50,10%,2'),
    });
    await page.getByRole('button', { name: 'Indlæs Google-tal' }).click();
    await expect(page.locator('#seo-status')).toContainText('Gem perioden for at beholde tallene for 2 sider');
    await save.click();
    await expect(page.locator('#seo-status')).toContainText('Gemt: 2 sider for 28 dage');
    await expect(save).toBeHidden();
    expect(await app.count('seo_search_metrics')).toBe(3);
    await space.getByLabel('Vælg side').selectOption({ label: 'Shippy på dansk' });
    const rows = space.locator('#analytics-trend-rows tr');
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0)).toContainText('40');
    await expect(rows.nth(1)).toContainText('Tekst udgivet i CMS’et');
    await expect(rows.nth(1)).toContainText('midt i perioden nedenfor');
    await expect(rows.nth(2).getByRole('cell')).toHaveText([/–/, '9', '180', '5 %', '13,5']);
    await expect(space.locator('#analytics-trend-note')).toContainText('En udgivelse gælder sidens tekst på alle sprog');
    await expect(space.locator('#analytics-trend-note')).toContainText('CMS’ets aktivitet rækker kun tilbage til');
    await expect(space.locator('#analytics-trend-note')).not.toContainText('har ingen udgivelser');
    expect(sent.at(-1)).toEqual({});
    await page.reload();
    await space.getByLabel('Vælg side').selectOption({ label: 'Shippy på dansk' });
    await expect(space.locator('#analytics-trend-rows tr')).toHaveCount(3);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(testInfo.project.use.viewport.width);
  } finally { await app.close(); }
});
