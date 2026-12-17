import { test, expect } from '@playwright/test';
import { startSite } from '../../tools/ux-site.mjs';
import { prepareContext } from './fixtures.mjs';
import { sampleDelivery } from './delivery-fixture.mjs';

test('Delivery preserves the repository and scenario through reload, Back, full view and weekly review', async ({ context, page, isMobile }) => {
  const app = await startSite({ syntheticDelivery: sampleDelivery() });
  try {
    await prepareContext(context, app.base);
    await page.goto(app.base);
    await page.locator('#development-views').getByRole('link', { name: 'Delivery' }).click();
    const frame = page.frameLocator('#development-frame');
    await expect(frame.locator('#open-total')).toHaveText('32');
    await expect(frame.locator('#repo-list a')).toHaveCount(4);
    await expect(page.getByRole('heading', { name: 'Delivery', exact: true })).toHaveCount(1);
    await expect(frame.locator('#burndown svg text').filter({ hasText: 'Opening' })).toHaveCount(1);
    if (isMobile) {
      await expect(frame.locator('.jump')).toBeVisible();
      await frame.locator('.jump').click();
      await expect(frame.locator('#capacity-gap')).toBeInViewport();
    }
    await expect(frame.locator('#repo-list')).toContainText('No mapped work');
    await frame.getByRole('link', { name: '30 days', exact: true }).click();
    await frame.locator('#repo-list a').filter({ hasText: 'example' }).click();
    await expect(frame.locator('#capacity-gap')).toHaveText('+9.0');
    await expect(frame.locator('#burndown svg')).toBeVisible();
    await expect(page).toHaveURL(/#.*repo=example/);
    await expect(page.locator('#development-open')).toHaveAttribute('href', /delivery.html#.*repo=example/);
    await page.reload();
    await expect(frame.locator('#open-total')).toHaveText('30');
    await frame.getByRole('link', { name: 'No new work' }).click();
    await expect(frame.locator('#capacity-gap')).toHaveText('+6.0');
    await page.goBack();
    await expect(frame.locator('#capacity-gap')).toHaveText('+9.0');
    await frame.getByRole('link', { name: 'Last week' }).click();
    await expect(frame.locator('#highlights')).toContainText('Merged PRs');
    await expect(frame.locator('#highlights')).not.toContainText('Urgent');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(await frame.locator('html').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await frame.getByRole('link', { name: 'All repositories', exact: true }).click();
    await expect(frame.locator('#open-total')).toHaveText('32');
  } finally { await app.close(); }
});

test('A missing report is not zero. A private import stays on the device and invalid files preserve good data', async ({ page, context }) => {
  const app = await startSite({ syntheticDelivery: null });
  try {
    await prepareContext(context, app.base);
    const requests = [];
    page.on('request', request => requests.push([request.method(), request.url()]));
    await page.goto(app.base + '_development/delivery.html');
    await expect(page.locator('#notice')).toContainText('No delivery report');
    await expect(page.locator('#open-total')).toHaveCount(0);
    const allowed = ['delivery.html', 'delivery.css', 'styles.css', 'delivery.js', 'delivery-model.js', 'delivery.json'];
    expect(requests.map(([method, url]) => method + ' ' + url).sort())
      .toEqual(allowed.map(name => 'GET ' + app.base + '_development/' + name).sort());
    const loaded = requests.length;
    const choose = data => page.locator('input[type=file]').setInputFiles({
      name: 'report.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)),
    });
    const data = sampleDelivery();
    const id = 'a'.repeat(32);
    await choose({ data, links: { overview: id, weekly: id, review: id, unread: [2, 4] } });
    await expect(page.locator('#open-total')).toHaveText('32');
    await expect(page.getByRole('link', { name: 'Reading list (2)' })).toHaveAttribute('href', 'https://app.notion.com/p/' + id);
    await page.locator('select').selectOption('example');
    await expect(page.locator('h1 a')).toHaveAttribute('href', 'https://github.com/TBD-APS/example');
    const invalid = sampleDelivery();
    invalid.daily.rows[0].repo = 'example/other';
    await choose(invalid);
    await expect(page.locator('#notice')).toContainText('Could not read');
    await expect(page.locator('h1 a')).toHaveAttribute('href', 'https://github.com/TBD-APS/example');
    await choose({ data, links: { overview: id, weekly: id, review: 'https://example.invalid', unread: [] } });
    await expect(page.getByRole('link', { name: 'Reading list (2)' })).toHaveAttribute('href', 'https://app.notion.com/p/' + id);
    await expect(page.locator('#notice')).toContainText('Could not read');
    await expect(page.locator('#open-total')).toHaveText('30');
    await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
    expect(requests).toHaveLength(loaded);
    await page.reload();
    await expect(page.locator('#notice')).toContainText('No delivery report');
    await expect(page.locator('#open-total')).toHaveCount(0);
  } finally { await app.close(); }
});

test('Delivery distinguishes a failed request, invalid counts and a display failure', async ({ context, page }) => {
  const app = await startSite({ syntheticDelivery: sampleDelivery() });
  try {
    await prepareContext(context, app.base);
    const url = app.base + '_development/delivery.html';
    const endpoint = app.base + '_development/delivery.json';
    const notice = page.locator('#notice');
    await page.route(endpoint, route => route.fulfill({ status: 503 }), { times: 1 });
    await page.goto(url);
    await expect(notice).toContainText('unavailable');
    await page.route(endpoint, route => route.fulfill({ json: {} }), { times: 1 });
    await page.reload();
    await expect(notice).toContainText('Invalid delivery report');
    await page.addInitScript(() => {
      const create = document.createElementNS.bind(document);
      document.createElementNS = (...args) => {
        if (args[1] === 'svg') throw new Error('Simulated drawing failure');
        return create(...args);
      };
    });
    await page.reload();
    await expect(notice).toContainText('could not be displayed');
    await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
    await expect(page.locator('#open-total')).toHaveCount(0);
  } finally { await app.close(); }
});
