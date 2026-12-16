import { test, expect } from './fixtures.mjs';

test('example titles and the privacy link are 44px tap targets', async ({ page, app }) => {
  await page.goto(app.base);
  for (const name of ['Summer produce offer', 'Aarhus delivery', 'Receive a batch of oats', 'Pickup delayed at North Terminal']) {
    const box = await page.getByRole('link', { name, exact: true }).boundingBox();
    expect(box.height).toBeGreaterThanOrEqual(44);
  }
  await page.goto(app.base + 'pricing/');
  const privacy = await page.getByRole('link', { name: 'How we handle your data' }).boundingBox();
  expect(privacy.height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
});

test('public routes open exact seeded records and actions survive reload', async ({ page, app }) => {
  const response = await page.goto(app.base);
  expect(response.status()).toBe(200);
  await page.getByRole('link', { name: 'Try Shippy' }).click();
  await expect(page).toHaveURL(app.base + 'shippy/shipments/shp-2048/');
  await page.getByLabel('Received by').fill('Alex Jensen');
  await page.getByRole('button', { name: 'Complete delivery', exact: true }).click();
  await expect(page.locator('#scenario-result')).toContainText('Delivered to Alex Jensen');
  await page.reload();
  await expect(page.getByLabel('Received by')).toHaveValue('Alex Jensen');
  await expect(page.locator('#history')).toContainText('received by Alex Jensen');
});

test('offer approval creates a stable order and delivery records its receiver', async ({ page, app }) => {
  await page.goto(app.base + 'tradey/offers/offer-1048/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Summer produce');
  await page.getByRole('button', { name: 'Approve offer', exact: true }).click();
  await expect(page).toHaveURL(app.base + 'tradey/orders/order-1048/');
  await expect(page.locator('#scenario-result')).toContainText('Order created');
  await page.reload();
  await expect(page.locator('#scenario-result')).toContainText('Order created');
  await page.goto(app.base + 'shippy/shipments/shp-2048/');
  await page.getByLabel('Received by').fill('Alex Jensen');
  await page.getByRole('button', { name: 'Complete delivery', exact: true }).click();
  await expect(page.locator('#scenario-result')).toContainText('Delivered to Alex Jensen');
});

test('pricing sends a real enquiry and shows only its safe receipt', async ({ page, app }) => {
  await page.goto(app.base + 'pricing/?product=shippy&package=shippy-track#enquiry');
  await expect(page.locator('#package')).toHaveValue('shippy-track');
  await page.getByLabel('Company', { exact: true }).fill('Holm & Co');
  await page.getByLabel('Your name', { exact: true }).fill('Alex Jensen');
  await page.getByLabel('Email', { exact: true }).fill('alex@example.test');
  await page.getByRole('button', { name: 'Request a quote', exact: true }).click();
  await expect(page.locator('#enquiry-result')).toContainText('Request received');
  expect(await app.count('sales_customers')).toBe(1);
  expect(await app.count('sales_opportunities')).toBe(1);
});

test('a reset restores one example and preserves the other product', async ({ page, app }) => {
  await page.goto(app.base + 'tradey/offers/offer-1048/');
  await page.getByRole('button', { name: 'Approve offer', exact: true }).click();
  await expect(page.locator('#scenario-result')).toContainText('Order created');
  await page.goto(app.base + 'shippy/shipments/shp-2048/');
  await page.getByLabel('Received by').fill('Alex Jensen');
  await page.getByRole('button', { name: 'Complete delivery', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Delivery complete', exact: true })).toBeDisabled();
  await page.reload();
  await page.getByRole('button', { name: 'Start over', exact: true }).click();
  await expect(page.locator('#scenario-result')).toHaveText('The original example is ready again');
  await expect(page.getByRole('button', { name: 'Complete delivery', exact: true })).toBeEnabled();
  await expect(page.getByLabel('Received by')).toHaveValue('');
  await page.goto(app.base + 'tradey/orders/order-1048/');
  await expect(page.locator('#scenario-result')).toContainText('Order created');
});

test('blocked browser storage still permits actions with a visible warning', async ({ page, app }) => {
  await page.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('Unavailable', 'SecurityError'); } }); });
  await page.goto(app.base + 'shippy/shipments/shp-2048/');
  await expect(page.locator('#storage-notice')).toBeVisible();
  await page.getByLabel('Received by').fill('Alex Jensen');
  await page.getByRole('button', { name: 'Complete delivery', exact: true }).click();
  await expect(page.locator('#scenario-result')).toContainText('Delivered to Alex Jensen');
  await expect(page.locator('#history')).toContainText('received by Alex Jensen');
});

test('Producey and Roady appear without listing Workslip or touching live APIs', async ({ page, app }) => {
  await page.goto(app.base);
  await expect(page.getByText('Ready to try. No sign-in needed.')).toBeVisible();
  for (const product of ['Tradey', 'Shippy', 'Producey', 'Roady']) {
    await expect(page.getByRole('link', { name: 'Try ' + product, exact: true })).toBeVisible();
  }
  await page.getByRole('link', { name: 'Try Producey', exact: true }).click();
  await expect(page).toHaveURL(app.base + 'producey/receipts/rcv-1042/');
  await page.getByRole('button', { name: 'Post receipt' }).click();
  await expect(page.locator('#stock-balance')).toHaveText('84 kg');
  await page.goto(app.base);
  await page.getByRole('link', { name: 'Try Roady', exact: true }).click();
  await expect(page).toHaveURL(app.base + 'roady/exceptions/exc-1042/');
  await page.getByRole('button', { name: 'Acknowledge delay' }).click();
  await page.getByRole('checkbox', { name: 'Revised pickup confirmed' }).check();
  await page.getByRole('button', { name: 'Resolve exception' }).click();
  await expect(page.locator('#scenario-result')).toContainText('15:30 pickup confirmed');
  expect(await app.count('sales_customers')).toBe(0);
  expect(await app.count('sales_opportunities')).toBe(0);
});

test('Workslip is a customer story now: no walkthrough, price or product choice offers it', async ({ page, app }) => {
  await page.goto(app.base);
  await expect(page.getByText('Ready to try. No sign-in needed.')).toBeVisible();
  await expect(page.locator('.demo-card')).toHaveText([/Tradey/, /Shippy/, /Producey/, /Roady/]);
  await expect(page.locator('main')).not.toContainText('Workslip');
  await page.goto(app.base + 'pricing/?product=workslip&package=workslip-core#enquiry');
  await expect(page.locator('#catalog-status')).toContainText('Current prices');
  await expect(page.locator('#product option')).toHaveText(['Tradey', 'Shippy']);
  await expect(page.locator('#product')).toHaveValue('shippy');
  await expect(page.locator('#package')).toHaveValue('');
  await expect(page.locator('main')).not.toContainText('Workslip');
  for (const route of ['', 'pricing/', 'tradey/', 'shippy/install/', 'shippy/shipments/shp-2048/']) {
    await page.goto(app.base + route);
    expect(await page.locator('a[href*="workslip" i]').count(), route).toBe(0);
  }
});

test('old Workslip demo links move permanently to the plumbing story', async ({ page, app }) => {
  for (const route of ['workslip/', 'workslip/jobs/ws-1042/', 'workslip/materials/mat-101/', 'workslip/install/', 'workslip/manifest.webmanifest', 'workslip/qr/mat-101.png']) {
    const response = await page.request.get(app.base + route, { maxRedirects: 0 });
    expect(response.status(), route).toBe(301);
    expect(response.headers().location, route).toBe('https://mrsoftware.dk/stories/the-job/');
  }
  // Playwright routes only the first URL in a redirect chain. Serve just the
  // final document in Chrome so the real local 301 works without public DNS.
  const story = 'https://mrsoftware.dk/stories/the-job/';
  const session = await page.context().newCDPSession(page);
  try {
    await session.send('Fetch.enable', { patterns: [{ urlPattern: story, resourceType: 'Document' }] });
    session.once('Fetch.requestPaused', ({ requestId }) => session.send('Fetch.fulfillRequest', {
      requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'text/html' }],
      body: Buffer.from('<h1>The job</h1>').toString('base64'),
    }));
    const oldLink = app.base + 'workslip/jobs/ws-1042/';
    const response = await page.goto(oldLink);
    expect(response.request().redirectedFrom()?.url()).toBe(oldLink);
    await expect(page).toHaveURL(story);
    await expect(page.getByRole('heading', { name: 'The job' })).toBeVisible();
  } finally { await session.detach(); }
});

test('an installed Workslip demo removes its saved example and lets go of its pages', async ({ page, app }) => {
  await page.goto(app.base);
  const result = await page.evaluate(async () => {
    // What an installed demo left behind: its saved pages and its worker for /workslip/.
    const saved = await caches.open('mrsoftware-workslip-0123456789abcdef');
    await saved.put('/workslip/jobs/ws-1042/', new Response('<h1>Kitchen service</h1>'));
    await caches.open('mrsoftware-tradey-0123456789abcdef');
    const registration = await navigator.serviceWorker.register('/workslip/sw.js', { scope: '/workslip/' });
    for (let attempt = 0; attempt < 100 && (await navigator.serviceWorker.getRegistrations()).length; attempt++) await new Promise(resolve => setTimeout(resolve, 50));
    return { scope: new URL(registration.scope).pathname, registrations: (await navigator.serviceWorker.getRegistrations()).length, caches: await caches.keys() };
  });
  expect(result).toEqual({ scope: '/workslip/', registrations: 0, caches: ['mrsoftware-tradey-0123456789abcdef'] });
});
