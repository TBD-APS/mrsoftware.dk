import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { fileURLToPath } from 'node:url';
import { dashboardHost } from '../../dashboard/sign-in.mjs';
import { createAzureDashboardHandler, loadDashboardSite } from '../../tools/azure-dashboard-origin.mjs';
import { dashboardEnv, sessionCookie, testAuthy, testToken } from './sign-in-fixture.mjs';
import { data, graphs } from './snapshot-fixture.mjs';

const origin = 'https://' + dashboardHost;
const root = fileURLToPath(new URL('../../', import.meta.url));

// The real handler answers every request to the dashboard host. Nothing else is reachable.
async function open(context, snapshot) {
  const handle = createAzureDashboardHandler({ site: await loadDashboardSite(root), readSnapshot: async () => snapshot, env: dashboardEnv, authy: testAuthy });
  const seen = { outside: [], refused: [] };
  await context.route('**/*', async route => {
    const request = route.request();
    if (new URL(request.url()).origin !== origin) { seen.outside.push(request.url()); return route.abort(); }
    const headers = { ...await request.allHeaders(), cookie: sessionCookie(await testToken()) };
    const result = await handle(new Request(request.url(), { method: request.method(), headers }));
    if (!result.ok) seen.refused.push(request.url());
    return route.fulfill({ status: result.status, headers: Object.fromEntries(result.headers), body: Buffer.from(await result.arrayBuffer()) });
  });
  return seen;
}

test('the Azure dashboard shows every view from its own page, without the company homepage', async ({ context, page }, testInfo) => {
  const seen = await open(context, { data, graphs, delivery: null, errors: null });
  const failures = [];
  page.on('pageerror', error => failures.push(error.message));
  page.on('console', message => { if (message.type() === 'error') failures.push(message.text()); });
  await page.goto(origin + '/');
  const frame = page.frameLocator('#development-frame');
  await expect(page.getByRole('heading', { level: 1, name: 'Development overview' })).toBeVisible();
  await expect(frame.locator('#completed-value')).toHaveText(String(data.portfolio.completed));
  await expect(frame.locator('#remaining-value')).toHaveText(String(data.portfolio.remaining));
  await testInfo.attach('azure-dashboard-tasks', { body: await page.screenshot(), contentType: 'image/png' });
  const views = page.getByRole('navigation', { name: 'Development views' });
  for (const [name, ready] of [['MR SAASy', '#code-network svg'], ['Tradey', '#code-network svg'], ['Fejloversigt', '#linear-count'], ['Delivery', '.import']]) {
    await views.getByRole('link', { name }).click();
    await expect(views.locator('[aria-current="page"]')).toHaveText(name);
    await expect(frame.locator(ready).first()).toBeVisible();
    await testInfo.attach('azure-dashboard-' + name, { body: await page.screenshot(), contentType: 'image/png' });
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  const signOut = page.getByRole('link', { name: 'Sign out' });
  expect((await signOut.boundingBox()).height).toBeGreaterThanOrEqual(44);
  const edges = await page.evaluate(() => ['.development-top', '#development-overview'].map(selector => {
    const box = document.querySelector(selector), style = getComputedStyle(box);
    return box.getBoundingClientRect().left + parseFloat(style.paddingLeft);
  }));
  expect(edges[0]).toBe(edges[1]);
  await signOut.click();
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
  expect(failures).toEqual([]);
  expect(seen).toEqual({ outside: [], refused: [] });
});

test('without a snapshot the Azure dashboard says so instead of showing sample numbers', async ({ context, page }, testInfo) => {
  await open(context, null);
  await page.goto(origin + '/');
  const frame = page.frameLocator('#development-frame');
  await expect(frame.getByRole('heading', { name: 'No snapshot has been added yet' })).toBeVisible();
  await expect(frame.locator('#completed-value')).toHaveCount(0);
  // Last, because the checker adds styles of its own that the page's policy refuses.
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()).violations).toEqual([]);
  await testInfo.attach('azure-dashboard-empty', { body: await page.screenshot(), contentType: 'image/png' });
});
