import { test, expect } from '@playwright/test';
import { startSite } from '../../tools/ux-site.mjs';
import { prepareContext } from './fixtures.mjs';

const endpoint = 'https://demos.mrsoftware.dk/api/enquiries';
const reference = '11111111-1111-4111-8111-111111111111';
const copy = {
  en: {
    sending: 'Sending your request…',
    received: `Request received. Reference ${reference}. We will reply by email.`,
    retry: 'We could not confirm your request. Please try again with the same details, or email us. A retry does not create a second request.',
    unconfirmed: 'We could not confirm your request. Please try again, or email us.',
    rateLimited: 'Too many requests have been sent from this network. Please try again in an hour, or email us.',
  },
  da: {
    sending: 'Sender din forespørgsel…',
    received: `Din forespørgsel er modtaget. Reference: ${reference}. Vi svarer på mail.`,
    retry: 'Vi kunne ikke bekræfte din forespørgsel. Prøv igen med de samme oplysninger, eller skriv til os på mail. Et nyt forsøg opretter ikke endnu en forespørgsel.',
    unconfirmed: 'Vi kunne ikke bekræfte din forespørgsel. Prøv igen, eller skriv til os på mail.',
    rateLimited: 'Der er sendt for mange forespørgsler fra dette netværk. Prøv igen om en time, eller skriv til os på mail.',
  },
};

async function mockEnquiries(page, onPost) {
  await page.route(endpoint, async route => {
    const request = route.request();
    const headers = { 'Access-Control-Allow-Origin': request.headers().origin };
    if (request.method() === 'GET') return route.fulfill({ json: { supportsOtherProduct: true }, headers });
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: {
      ...headers, 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type, X-Requested-With',
    } });
    expect(request.method()).toBe('POST');
    return onPost(route, headers, request.postDataJSON());
  });
}

async function fillForm(page) {
  await page.locator('#book-company').fill('North Quay');
  await page.locator('#book-name').fill('Ada Prospect');
  await page.locator('#book-email').fill('ada@example.test');
  await expect(page.locator('#book-product option[value="other"]')).toBeEnabled();
  await page.locator('#book-product').selectOption('other');
  await page.locator('#book-message').fill('An example workflow.');
  await page.locator('#book-demo-form').getByRole('checkbox').check();
}

for (const language of ['en', 'da']) {
  test(`${language}: send the edited quote and keep walkthroughs separate`, async ({ page, context }) => {
    const app = await startSite();
    const seen = [];
    const base = app.base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk') + (language === 'da' ? 'da/' : '');
    const product = page.locator('#book-product');
    const message = page.locator('#book-message');
    try {
      await prepareContext(context, app.base);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await mockEnquiries(page, async (route, headers, body) => {
        seen.push(body);
        await route.fulfill({ status: 201, json: { received: true, reference }, headers });
      });
      await page.goto(base + 'products/shippy/');
      const walkthroughs = page.locator('.hero-actions a[href*="/contact/"], .faq a[href*="/contact/"], .cta-night a[href*="/contact/"]');
      await expect(walkthroughs).toHaveCount(3);
      for (const link of await walkthroughs.all()) {
        await expect(link).toHaveAttribute('href', new URL(base).pathname + 'contact/#book-demo-shippy');
      }
      await page.locator('[data-build-card="roady"] button').click();
      await page.locator('[data-build-summary] a').click();
      await expect(message).toHaveValue(/Roady/);
      const edited = await message.inputValue() + '\nThree delivery routes.';
      await message.fill(edited);
      await product.selectOption('tradey');
      await expect(message).toHaveValue('');
      await product.selectOption('shippy');
      await expect(message).toHaveValue(edited);
      await page.locator('#book-company').fill('North Quay');
      await page.locator('#book-name').fill('Ada Prospect');
      await page.locator('#book-email').fill('ada@example.test');
      const form = page.locator('#book-demo-form');
      await form.getByRole('checkbox').check();
      expect(seen).toEqual([]);
      await form.getByRole('button', { name: language === 'da' ? 'Bed om et tilbud' : 'Request a quote' }).click();
      await expect(page.locator('#book-demo-result')).toHaveText(copy[language].received);
      expect(seen).toHaveLength(1);
      expect(seen[0]).toMatchObject({ product: 'shippy', message: edited });
      await expect(message).toHaveValue('');

      await page.goBack();
      await walkthroughs.first().click();
      await expect(product).toHaveValue('shippy');
      await expect(message).toHaveValue('');
      await product.selectOption('tradey');
      await expect(product).toHaveValue('tradey');
      await page.goto(base);
      await page.locator('.workflow-hero .hero-actions a[href$="#book-demo"]').click();
      await expect(product).toHaveValue('');
      await expect(message).toHaveValue('');
    } finally { await app.close(); }
  });

  test(`${language}: homepage stories preselect an editable workspace`, async ({ page, context }) => {
    const app = await startSite();
    const seen = [];
    const base = app.base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk') + (language === 'da' ? 'da/' : '');
    const requestLabel = language === 'da' ? 'Bed om en gennemgang' : 'Request a walkthrough';
    try {
      await prepareContext(context, app.base);
      await mockEnquiries(page, async (route, headers, body) => {
        seen.push(body);
        await route.fulfill({ status: 201, json: { received: true, reference }, headers });
      });

      await page.goto(base);
      const hero = page.locator('.workflow-hero');
      await expect(hero.getByRole('link', { name: requestLabel })).toBeInViewport({ ratio: 1 });
      // Simulate a previous quote request that never reached its form. The
      // plumbing story visit must discard it before the later Shippy story visit.
      await page.evaluate(() => sessionStorage.setItem('mr-software-shippy-quote', 'Interrupted quote'));
      for (const [story, product] of [['the-job', ''], ['the-shipment', 'shippy']]) {
        const path = hero.locator(`a[href$="/stories/${story}/"]`);
        await expect(path).toBeInViewport({ ratio: 1 });
        await path.focus();
        await page.keyboard.press('Enter');
        await expect(page).toHaveURL(base + `stories/${story}/`);
        await page.locator('.story-walkthrough-cta').getByRole('link', { name: requestLabel }).click();
        await expect(page).toHaveURL(base + (product ? `contact/#book-demo-${product}` : 'contact/#book-demo'));
        await expect(page.locator('#book-demo-heading')).toBeInViewport();
        await expect(page.locator('#book-product')).toHaveValue(product);
        await expect(page.locator('#book-company')).toHaveValue('');
        await expect(page.locator('#book-message')).toHaveValue('');
        expect(await page.evaluate(() => sessionStorage.getItem('mr-software-shippy-quote'))).toBeNull();
        await expect(page.locator('#book-demo-form').getByRole('checkbox')).not.toBeChecked();
        if (product === 'shippy') {
          await fillForm(page);
          await page.getByRole('button', { name: requestLabel }).click();
          await expect(page.locator('#book-demo-result')).toHaveText(copy[language].received);
          expect(seen).toHaveLength(1);
          expect(seen[0]).toMatchObject({ product: 'other', email: 'ada@example.test' });
        }
        await page.goto(base);
      }

      const proof = page.locator('#results');
      const screenshot = proof.getByRole('img');
      await screenshot.scrollIntoViewIfNeeded();
      await expect(screenshot).toHaveJSProperty('complete', true);
      expect(await screenshot.evaluate(image => image.naturalWidth)).toBeGreaterThan(0);
      expect(await proof.evaluate(section => section.nextElementSibling.id)).toBe('solutions');
      await proof.locator('.text-link a').click();
      await expect(page).toHaveURL(base + 'stories/the-job/');

      for (const address of ['#book-demo', '?product=unknown#book-demo', '#book-demo-tradey']) {
        await page.goto(base + 'contact/' + address);
        await expect(page.locator('#book-product')).toHaveValue('');
        await expect(page.locator('#book-product option[value="other"]')).toBeEnabled();
        await page.goto(base);
      }
      expect(seen).toHaveLength(1);
    } finally { await app.close(); }
  });

  test(`${language}: sending and receipt use the page language and preserve the reference`, async ({ page, context }, info) => {
    const app = await startSite();
    const seen = [];
    let releaseResponse;
    const responseReady = new Promise(resolve => { releaseResponse = resolve; });
    try {
      await prepareContext(context, app.base);
      await mockEnquiries(page, async (route, headers, body) => {
        seen.push(body);
        await responseReady;
        await route.fulfill({ status: 201, json: { received: true, reference }, headers });
      });
      await page.goto(app.base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk') + (language === 'da' ? 'da/' : '') + 'contact/#book-demo');
      await fillForm(page);
      const form = page.locator('#book-demo-form');
      const button = form.locator('button[type="submit"]');
      const result = page.getByRole('status');
      await button.click();
      await expect(result).toHaveText(copy[language].sending);
      await expect(form).toHaveAttribute('aria-busy', 'true');
      await expect(button).toBeDisabled();
      releaseResponse();
      await expect(result).toHaveText(copy[language].received);
      await expect(result).toBeFocused();
      await expect(form).not.toHaveAttribute('aria-busy', 'true');
      await expect(button).toBeEnabled();
      await expect(page.locator('#book-company')).toHaveValue('');
      expect(seen).toHaveLength(1);
      expect(seen[0]).toMatchObject({ company: 'North Quay', email: 'ada@example.test', product: 'other' });
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
      await info.attach(`receipt-${language}-${info.project.name}`, { body: await result.screenshot(), contentType: 'image/png' });
    } finally { releaseResponse(); await app.close(); }
  });

  test(`${language}: failures stay localized and retries keep one request id`, async ({ page, context }) => {
    const app = await startSite();
    const seen = [];
    const unavailable = 'Sales storage is unavailable. Please try again later.';
    const rateLimit = 'Too many enquiries from this network. Please try again later.';
    const scenarios = [
      { status: 503, json: { error: unavailable }, message: language === 'da' ? copy.da.retry : unavailable },
      { status: 503, json: null, message: copy[language].retry },
      { status: 429, json: { error: rateLimit }, message: language === 'da' ? copy.da.rateLimited : rateLimit },
      { status: 429, json: {}, message: copy[language].rateLimited },
      { status: 200, json: { received: true }, message: copy[language].unconfirmed },
      { status: 200, malformed: true, message: copy[language].unconfirmed },
      { networkFailure: true, message: copy[language].unconfirmed },
      { status: 201, json: { received: true, reference }, message: copy[language].received },
    ];
    try {
      await prepareContext(context, app.base);
      await mockEnquiries(page, async (route, headers, body) => {
        const scenario = scenarios[seen.length];
        seen.push(body);
        if (scenario.networkFailure) return route.abort('failed');
        return route.fulfill({ status: scenario.status, headers, contentType: 'application/json',
          body: scenario.malformed ? 'not JSON' : JSON.stringify(scenario.json) });
      });
      await page.goto(app.base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk') + (language === 'da' ? 'da/' : '') + 'contact/#book-demo');
      await fillForm(page);
      const form = page.locator('#book-demo-form');
      const button = form.locator('button[type="submit"]');
      const result = page.getByRole('status');
      for (const [index, scenario] of scenarios.entries()) {
        await button.click();
        await expect(result).toHaveText(scenario.message);
        await expect(result).toBeFocused();
        await expect(button).toBeEnabled();
        await expect(form).not.toHaveAttribute('aria-busy', 'true');
        if (index < scenarios.length - 1) await expect(page.locator('#book-company')).toHaveValue('North Quay');
        expect(seen).toHaveLength(index + 1);
        expect(seen[index]).toEqual(seen[0]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
      }
      await expect(page.locator('#book-company')).toHaveValue('');
    } finally { await app.close(); }
  });
}
