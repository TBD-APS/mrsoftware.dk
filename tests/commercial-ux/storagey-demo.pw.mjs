import path from 'node:path';
import { test, expect } from '@playwright/test';
import { startStorageyPreview } from '../../tools/preview-storagey.mjs';

test('anonymous Storagey visits have separate receipt states and reset in the current tab', async ({ page, browser }, info) => {
  const app = await startStorageyPreview();
  const other = await browser.newContext();
  try {
    const requests = [];
    const errors = [];
    page.on('request', request => requests.push([request.method(), request.url()]));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('pageerror', error => errors.push(error.message));
    const first = await page.goto(app.base);
    await page.waitForLoadState('networkidle');
    expect(first.status()).toBe(200);
    expect(first.headers()['content-security-policy']).toContain("connect-src 'none'");
    await expect(page.getByRole('heading', { name: 'Lageroverblik' })).toBeVisible();
    await expect(page.getByText('Eksempeldata', { exact: true })).toBeVisible();
    await expect(page.locator('form,input,textarea,[contenteditable]')).toHaveCount(0);
    const visible = page.locator('[data-example]:visible');
    await expect(visible.locator('[data-batch]')).toHaveCount(5);
    await expect(visible.locator('[data-review-batch]').first()).toHaveAttribute('data-review-batch', 'W-PAD-017');
    const wrap = visible.locator('[data-sku="WRAP-01"]');
    await expect(wrap.locator('[data-suggested]')).toHaveText('28 stk.');
    await wrap.getByText('Køb og beregning').click();
    await expect(wrap).toContainText('120 × 30 ÷ 90');
    const receipt = page.getByRole('button', { name: 'Modtag eksempelparti' });
    const before = requests.length;
    await receipt.click();
    await expect(visible.locator('[data-batch="DEMO-101"]')).toContainText('7 stk.');
    await expect(visible.locator('[data-review-batch]').nth(1)).toHaveAttribute('data-review-batch', 'DEMO-101');
    await expect(receipt).toBeDisabled();
    const secondPage = await other.newPage();
    await secondPage.goto(app.base);
    await expect(secondPage.locator('[data-example]:visible [data-batch="DEMO-101"]')).toHaveCount(0);
    await expect(secondPage.getByRole('button', { name: 'Modtag eksempelparti' })).toBeEnabled();
    await page.getByRole('button', { name: 'Lager Øst' }).click();
    await expect(visible.locator('[data-batch="E-WRP-108"]')).toBeVisible();
    await expect(visible.locator('[data-batch="DEMO-101"]')).toHaveCount(0);
    await page.getByRole('button', { name: 'Lager Vest' }).click();
    await expect(visible.locator('[data-batch="DEMO-101"]')).toBeVisible();
    if (process.env.STORAGEY_EVIDENCE_DIR) await page.screenshot({
      path: path.join(process.env.STORAGEY_EVIDENCE_DIR, `storagey-${info.project.name}.png`),
      fullPage: true, animations: 'disabled',
    });
    await page.getByRole('button', { name: 'Nulstil demo' }).click();
    await expect(visible.locator('[data-batch]')).toHaveCount(5);
    await expect(receipt).toBeEnabled();
    expect(requests).toHaveLength(before);
    await receipt.click();
    await page.reload();
    await expect(visible.locator('[data-batch="DEMO-101"]')).toHaveCount(0);
    expect(await page.evaluate(() => ({
      local: localStorage.length, session: sessionStorage.length, cookie: document.cookie,
      width: document.documentElement.scrollWidth, viewport: innerWidth, screen: screen.width,
    }))).toMatchObject({ local: 0, session: 0, cookie: '' });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize().width);
    const allow = new Set(['/', '/storagey/demo.css', '/storagey/demo.mjs', '/storagey/favicon.svg']);
    expect(requests.every(([method, url]) => method === 'GET' && new URL(url).origin === new URL(app.base).origin && allow.has(new URL(url).pathname))).toBe(true);
    expect(errors).toEqual([]);
    expect(await page.context().cookies()).toEqual([]);
  } finally {
    await other.close();
    await app.close();
  }
});

test('Storagey keeps a readable example with scripts disabled', async ({ browser }) => {
  const app = await startStorageyPreview();
  const browserContext = await browser.newContext({ javaScriptEnabled: false });
  try {
    const page = await browserContext.newPage();
    await page.goto(app.base);
    await expect(page.getByRole('heading', { name: 'Lageroverblik' })).toBeVisible();
    await expect(page.getByRole('table').getByText('W-WRP-014')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Modtag eksempelparti' })).toHaveCount(0);
  } finally {
    await browserContext.close();
    await app.close();
  }
});
