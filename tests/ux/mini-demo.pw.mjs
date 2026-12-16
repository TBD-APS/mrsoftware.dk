import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { startSite } from '../../tools/ux-site.mjs';
import { prepareContext } from './fixtures.mjs';

const labels = {
  en: { title: 'See a workflow in two steps.', next: 'See what changes', back: 'Back to the task', restart: 'Start again', first: 'Step 1 of 2', second: 'Step 2 of 2' },
  da: { title: 'Se en arbejdsgang i to trin.', next: 'Se, hvad der ændrer sig', back: 'Tilbage til opgaven', restart: 'Start forfra', first: 'Trin 1 af 2', second: 'Trin 2 af 2' },
};
const records = { tradey: 'tradey/offers/offer-1048/', shippy: 'shippy/shipments/shp-2048/' };

for (const language of ['en', 'da']) {
  test(`mini-demo journey: home to both screens and each working example (${language})`, async ({ page, context }, info) => {
    const app = await startSite();
    const base = app.base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk') + (language === 'da' ? 'da/' : '');
    const copy = labels[language];
    const errors = [];
    const writes = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => { if (!['GET', 'HEAD'].includes(request.method())) writes.push(request.method()); });
    try {
      await prepareContext(context, app.base);
      await page.goto(base);
      const entry = page.locator('.hero-demo-link').getByRole('link');
      await expect(entry).toBeVisible();
      await expect(entry).toHaveAttribute('href', language === 'da' ? '/da/demo/#mini-demo' : '/demo/#mini-demo');
      await info.attach(`mini-demo-home-${language}-${info.project.name}`, { body: await page.screenshot(), contentType: 'image/png' });
      await entry.click();
      const viewer = page.locator('[data-mini-demo]');
      await expect(viewer).toHaveAttribute('data-enhanced', '');
      await expect(viewer.locator('#mini-demo-title')).toHaveText(copy.title);
      await expect(viewer.locator('input[value="workslip"]')).toHaveCount(0);
      await expect(viewer.locator('.mini-demo-notice')).toContainText(language === 'da' ? 'opdigtede data' : 'fictional records');

      for (const product of ['tradey', 'shippy']) {
        const radio = viewer.locator(`input[value="${product}"]`);
        await radio.check();
        await expect(viewer.locator('[data-mini-status]:visible')).toHaveText(copy.first);
        await expect(viewer.locator('[data-mini-progress="1"]')).toHaveAttribute('data-mr-current', '');
        await expect(viewer.locator('[data-mini-product]:visible')).toHaveCount(1);
        await viewer.getByRole('button', { name: copy.next, exact: true }).click();
        await expect(page).toHaveURL(base + `demo/#mini-demo-${product}-2`);
        await expect(viewer.locator('[data-mini-status]:visible')).toHaveText(copy.second);
        await expect(viewer.locator('[data-mini-progress="2"]')).toHaveAttribute('data-mr-current', '');
        await expect(viewer.locator('[data-mini-progress="1"]')).not.toHaveAttribute('data-mr-current', '');
        const panel = viewer.locator(`[data-mini-product="${product}"][data-mini-step="2"]`);
        await expect(panel).toBeVisible();
        await expect(panel.getByRole('heading', { level: 3 })).toBeFocused();
        await expect(page.locator('.language-switch')).toHaveAttribute('href', (language === 'da' ? '/demo/' : '/da/demo/') + `#mini-demo-${product}-2`);
        await expect(viewer.locator('[data-mini-product]:visible')).toHaveCount(1);
        await expect(panel.getByRole('link')).toHaveAttribute('href', language === 'da' ? `https://demos.mrsoftware.dk/${records[product]}` : `/demos/${product}/`);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
        await info.attach(`mini-demo-${language}-${product}-${info.project.name}`, { body: await viewer.screenshot(), contentType: 'image/png' });
        await viewer.getByRole('button', { name: copy.back, exact: true }).click();
        await expect(page).toHaveURL(base + `demo/#mini-demo-${product}-1`);
        await expect(radio).toBeChecked();
      }
      await viewer.getByRole('button', { name: copy.next, exact: true }).click();
      await viewer.getByRole('button', { name: copy.restart, exact: true }).click();
      await expect(viewer.locator('input[value="tradey"]')).toBeChecked();
      await expect(viewer.locator('[data-mini-status]:visible')).toHaveText(copy.first);
      expect(errors).toEqual([]);
      expect(writes).toEqual([]);
    } finally { await app.close(); }
  });
}

test('mini-demo supports keyboard selection, browser history and a reloaded result link', async ({ page, context }) => {
  const app = await startSite();
  const base = app.base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk');
  try {
    await prepareContext(context, app.base);
    await page.goto(base + 'demo/#mini-demo');
    const viewer = page.locator('[data-mini-demo]');
    // The last option wraps to the first, the default.
    await viewer.locator('input[value="shippy"]').check();
    await page.keyboard.press('ArrowRight');
    await expect(viewer.locator('input[value="tradey"]')).toBeChecked();
    await viewer.getByRole('button', { name: 'See what changes', exact: true }).click();
    await page.goBack();
    await expect(viewer.locator('[data-mini-status]:visible')).toHaveText('Step 1 of 2');
    await expect(viewer.locator('input[value="tradey"]')).toBeChecked();
    await page.goForward();
    await expect(viewer.locator('[data-mini-status]:visible')).toHaveText('Step 2 of 2');
    await page.reload();
    await expect(viewer.locator('#mini-demo-tradey-2')).toBeVisible();
    await expect(page.locator('.language-switch')).toHaveAttribute('href', '/da/demo/#mini-demo-tradey-2');
    await viewer.getByRole('button', { name: 'Back to the task', exact: true }).click();
    await expect(viewer.locator('input[value="tradey"]')).toBeChecked();
    await expect(viewer.locator('[data-mini-status]:visible')).toHaveText('Step 1 of 2');
    await page.goto(base + 'demo/#mini-demo-shippy-2');
    await expect(viewer).toHaveAttribute('data-enhanced', '');
    await page.locator('.language-switch').click();
    await expect(page).toHaveURL(base + 'da/demo/#mini-demo-shippy-2');
    await expect(viewer.locator('[data-mini-status]:visible')).toHaveText('Trin 2 af 2');
    await viewer.getByRole('button', { name: 'Tilbage til opgaven', exact: true }).click();
    await expect(viewer.locator('[data-mini-status]:visible')).toHaveText('Trin 1 af 2');
    await expect(viewer.locator('input[value="shippy"]')).toBeChecked();
  } finally { await app.close(); }
});

test('mini-demo keeps both screens accessible and inside a narrow viewport', async ({ page, context }) => {
  const app = await startSite();
  const base = app.base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk');
  try {
    await prepareContext(context, app.base);
    await page.goto(base + 'demo/#mini-demo');
    const viewer = page.locator('[data-mini-demo]');
    for (const step of ['1', '2']) {
      if (step === '2') await viewer.getByRole('button', { name: 'See what changes', exact: true }).click();
      const accessibility = await new AxeBuilder({ page }).include('[data-mini-demo]').analyze();
      expect(accessibility.violations).toEqual([]);
      for (const width of [320, 390, 768, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${width}px / step ${step}`).toBeLessThanOrEqual(1);
      }
    }
  } finally { await app.close(); }
});

test('mini-demo leaves real example links available without JavaScript', async ({ browser }) => {
  const app = await startSite();
  const context = await browser.newContext({ javaScriptEnabled: false });
  try {
    await prepareContext(context, app.base);
    const page = await context.newPage();
    await page.goto(app.base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk') + 'demo/');
    const viewer = page.locator('[data-mini-demo]');
    await expect(viewer.locator('.mini-demo-controls')).toBeHidden();
    for (const product of ['tradey', 'shippy']) {
      await expect(viewer.locator(`[data-related-from="mini-${product}"]`).getByRole('link')).toBeVisible();
    }
  } finally { await context.close(); await app.close(); }
});
