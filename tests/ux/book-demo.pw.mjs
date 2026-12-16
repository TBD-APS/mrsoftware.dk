import { test, expect } from '@playwright/test';
import { startSite } from '../../tools/ux-site.mjs';
import { prepareContext } from './fixtures.mjs';

const publicBase = base => base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk');
const reference = '11111111-1111-4111-8111-111111111111';
const layerEvents = page => page.evaluate(() => (window.dataLayer ?? []).map(entry => entry?.event ?? entry?.[0]));

test('Request a walkthrough posts one enquiry and shows the receipt', async ({ page, context }) => {
  const app = await startSite();
  const seen = [];
  try {
    await prepareContext(context, app.base, { tagChoice: null });
    await page.route('https://demos.mrsoftware.dk/api/enquiries', async route => {
      const request = route.request();
      const origin = request.headers().origin;
      if (request.method() === 'GET') {
        await route.fulfill({ json: { supportsOtherProduct: true }, headers: { 'Access-Control-Allow-Origin': origin } });
        return;
      }
      if (request.method() === 'OPTIONS') {
        await route.fulfill({ status: 204, headers: {
          'Access-Control-Allow-Origin': origin,
          'Access-Control-Allow-Methods': 'POST',
          'Access-Control-Allow-Headers': 'Content-Type, X-Requested-With',
        } });
        return;
      }
      seen.push({ method: request.method(), headers: request.headers(), body: request.postDataJSON() });
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        headers: { 'Access-Control-Allow-Origin': origin },
        body: JSON.stringify({ received: true, reference }),
      });
    });
    await page.goto(publicBase(app.base) + 'contact/#book-demo');
    expect(await layerEvents(page)).toEqual([]);
    await page.getByRole('region', { name: 'Google tags' }).getByRole('button', { name: 'Allow' }).click();
    const form = page.locator('#book-demo-form');
    await expect(form).toBeInViewport();
    await form.getByRole('button', { name: 'Request a walkthrough' }).click();
    await expect(page.locator('#book-demo-result')).toBeHidden();
    expect(seen).toEqual([]);
    expect(await layerEvents(page)).toEqual(['js']);

    await page.locator('#book-company').fill('North Quay');
    await page.locator('#book-name').fill('Ada Prospect');
    await page.locator('#book-email').fill('ada@example.test');
    await expect(page.locator('#book-product option[value=other]')).toBeEnabled();
    await page.locator('#book-product').selectOption('other');
    await page.locator('#book-message').fill('A short walkthrough of one shipment.');
    await form.getByRole('checkbox').check();
    await form.getByRole('button', { name: 'Request a walkthrough' }).click();
    await expect(page.locator('#book-demo-result')).toContainText(reference);
    await expect(page.locator('#book-demo-result')).toHaveAttribute('data-feedback', 'confirmed');
    await expect(page.locator('#book-demo-result')).toHaveAttribute('data-mr-confirmed', '');
    await expect(form).not.toHaveAttribute('aria-busy', 'true');
    expect(await layerEvents(page)).toEqual(['js', 'demo_enquiry_submitted']);
    expect(seen).toHaveLength(1);
    expect(seen[0].method).toBe('POST');
    expect(seen[0].headers['x-requested-with']).toBe('MRSoftware');
    expect(seen[0].headers['content-type']).toContain('application/json');
    expect(Object.keys(seen[0].body).sort()).toEqual(['company', 'email', 'message', 'name', 'packageId', 'product', 'requestId', 'website']);
    expect(seen[0].body).toMatchObject({ company: 'North Quay', name: 'Ada Prospect', email: 'ada@example.test', product: 'other', packageId: '', message: 'A short walkthrough of one shipment.', website: '' });
    expect(seen[0].body.requestId).toMatch(/^[0-9a-f-]{36}$/i);

    await page.goto(publicBase(app.base));
    await expect(page.locator('.workflow-hero .hero-actions').getByRole('link', { name: 'Request a walkthrough' })).toHaveAttribute('href', '/contact/#book-demo');
    await expect(page.locator('.nav .button-primary')).toHaveAttribute('href', '#contact');
  } finally {
    await app.close();
  }
});

test('A failed booking ends the busy state and keeps the email path', async ({ page, context }) => {
  const app = await startSite();
  try {
    await prepareContext(context, app.base, { tagChoice: null });
    await page.route('https://demos.mrsoftware.dk/api/enquiries', route => route.fulfill({
      status: 503,
      contentType: 'application/json',
      headers: { 'Access-Control-Allow-Origin': route.request().headers().origin },
      body: JSON.stringify({ error: 'Sales storage is unavailable. Please try again later.' }),
    }));
    await page.goto(publicBase(app.base) + 'contact/#book-demo');
    await page.getByRole('region', { name: 'Google tags' }).getByRole('button', { name: 'Allow' }).click();
    const form = page.locator('#book-demo-form');
    await page.locator('#book-company').fill('North Quay');
    await page.locator('#book-name').fill('Ada Prospect');
    await page.locator('#book-email').fill('ada@example.test');
    await page.locator('#book-product').selectOption('tradey');
    await form.getByRole('checkbox').check();
    await form.getByRole('button', { name: 'Request a walkthrough' }).click();
    await expect(page.locator('#book-demo-result')).toContainText('Sales storage is unavailable');
    await expect(page.locator('#book-demo-result')).not.toHaveAttribute('data-feedback', 'confirmed');
    await expect(page.locator('#book-demo-result')).not.toHaveAttribute('data-mr-confirmed', '');
    await expect(form).not.toHaveAttribute('aria-busy', 'true');
    expect(await layerEvents(page)).toEqual(['js']);
    await expect(form.getByRole('button', { name: 'Request a walkthrough' })).toBeEnabled();
    await expect(page.getByRole('link', { name: 'Email us' })).toHaveAttribute('href', /^mailto:wp@mrsoftware\.dk\?/);
  } finally {
    await app.close();
  }
});

for (const [locale, path] of [['English', 'contact/'], ['Danish', 'da/contact/']]) {
  test(`${locale} contact keeps booking and company contact without a street address`, async ({ page, context }) => {
    const app = await startSite();
    try {
      await prepareContext(context, app.base);
      const response = await page.goto(publicBase(app.base) + path);
      expect(response.status()).toBe(200);
      const details = page.locator('#details');
      await expect(details.getByRole('link', { name: 'wp@mrsoftware.dk', exact: true })).toHaveAttribute('href', 'mailto:wp@mrsoftware.dk');
      await expect(details.getByText('DK46743091', { exact: true })).toBeVisible();
      await expect(page.locator('#book-demo-form')).toBeVisible();
      await expect(details.locator('dt')).toHaveText(locale === 'English' ? ['Email', 'VAT'] : ['Mail', 'CVR']);
    } finally {
      await app.close();
    }
  });
}

test('Danish contact without JavaScript shows plain fallback and keeps email available', async ({ browser }) => {
  const app = await startSite();
  const context = await browser.newContext({ javaScriptEnabled: false });
  try {
    await prepareContext(context, app.base);
    const page = await context.newPage();
    await page.goto(publicBase(app.base) + 'da/contact/#book-demo');
    expect(await page.locator('#book-demo-form noscript').innerText()).toBe('Denne formular kræver JavaScript. Brug e-mail-linket ovenfor.');
    const hero = page.locator('main .make-contact .hero-actions');
    await expect(hero.getByRole('link', { name: 'Skriv til os', exact: true })).toHaveAttribute('href', /^mailto:wp@mrsoftware\.dk\?subject=Samtale%20om%20/);
    await expect(hero.getByRole('link', { name: 'Kundeservice', exact: true })).toHaveAttribute('href', '#customer-support');
    await expect(page.locator('#customer-support').getByRole('link', { name: 'wp@mrsoftware.dk', exact: true })).toHaveAttribute('href', 'mailto:wp@mrsoftware.dk?subject=Kundeservice%20hos%20MR%20Software');
  } finally { await context.close(); await app.close(); }
});
