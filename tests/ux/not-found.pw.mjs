import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { startSite } from '../../tools/ux-site.mjs';
import { prepareContext } from './fixtures.mjs';
import { useCaseJourneys } from './use-case-journeys.mjs';

// The footer is the product directory; the homepage cards are separate journeys.
const footerTarget = journey => journey.id === 'roady' ? '/products/roady/' : journey.target;

// Recovery tasks: return home, explore the four examples, or open Roady directly.
// Each takes one click and no fields, on desktop and phone.
const journeys = [
  { id: 'home', within: 'main', name: 'Go to the homepage', target: '/', heading: '#hero-heading' },
  { id: 'overview', within: 'main', name: 'Explore use cases', target: '/#solutions', heading: '#solutions-heading' },
  { id: 'roady', within: '.site-footer', name: 'Roady', target: '/products/roady/', heading: '#product-heading' },
];

for (const journey of journeys) {
  test(`recover from an unknown address: ${journey.id} in one click`, async ({ page, context }, testInfo) => {
    const app = await startSite();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    try {
      await prepareContext(context, app.base);
      const origin = new URL(app.base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk')).origin;
      const missing = origin + '/missing-use-case';
      const response = await page.goto(missing);
      expect(response.status()).toBe(404);
      expect(response.headers()['x-robots-tag']).toBe('noindex');
      await expect(page.getByRole('heading', { name: "We couldn't find that page." })).toBeInViewport();
      await expect(page.locator('.site-footer [data-link-list-from="use-cases"] a')).toHaveText(useCaseJourneys.map(item => item.name));
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      if (journey.id === 'home') {
        await testInfo.attach(`not-found-${testInfo.project.name}`, { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
      }
      await page.locator(journey.within).getByRole('link', { name: journey.name, exact: true }).click();
      await expect(page).toHaveURL(origin + journey.target);
      await expect(page.locator(journey.heading)).toBeInViewport();
      await page.goBack();
      await expect(page).toHaveURL(missing);
      expect((await page.reload()).status()).toBe(404);
      expect(errors).toEqual([]);
    } finally { await app.close(); }
  });
}

test('404 recovery and the four use cases work without JavaScript', async ({ browser, page }) => {
  const app = await startSite();
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: page.viewportSize() });
  try {
    await prepareContext(context, app.base);
    const origin = new URL(app.base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk')).origin;
    const noScriptPage = await context.newPage();
    expect((await noScriptPage.goto(origin + '/missing-use-case')).status()).toBe(404);
    const footer = noScriptPage.locator('.site-footer [data-link-list-from="use-cases"]');
    await expect(footer.locator('a')).toHaveText(useCaseJourneys.map(item => item.name));
    for (const journey of useCaseJourneys) {
      await expect(footer.getByRole('link', { name: journey.name, exact: true })).toHaveAttribute('href', footerTarget(journey));
    }
    await footer.getByRole('link', { name: 'Roady', exact: true }).click();
    await expect(noScriptPage).toHaveURL(origin + '/products/roady/');
    await expect(noScriptPage.getByRole('heading', { name: 'Know what is planned and what happened.', exact: true })).toBeInViewport();
    await expect(noScriptPage.locator('main a[href="/demo/roady/"]').first()).toBeVisible();
  } finally { await context.close(); await app.close(); }
});

for (const locale of [
  { language: 'en', prefix: '', code: 'Error 404', contact: 'Contact customer support', status: 'System status' },
  { language: 'da', prefix: '/da', code: 'Fejl 404', contact: 'Kontakt kundeservice', status: 'Systemstatus' },
]) {
  test(`404 recovery is keyboard-accessible and offers localized support (${locale.language})`, async ({ page, context }) => {
    const app = await startSite();
    try {
      await prepareContext(context, app.base);
      const origin = new URL(app.base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk')).origin;
      const response = await page.goto(origin + locale.prefix + '/missing-support-page/');
      expect(response.status()).toBe(404);
      expect(response.headers()['x-robots-tag']).toBe('noindex');
      await expect(page.locator('html')).toHaveAttribute('lang', locale.language);
      const main = page.getByRole('main');
      await expect(main.getByText(locale.code, { exact: true })).toBeVisible();
      const contact = main.getByRole('link', { name: locale.contact, exact: true });
      const status = main.getByRole('link', { name: locale.status, exact: true });
      await expect(contact).toHaveAttribute('href', locale.prefix + '/contact/#customer-support');
      await expect(status).toHaveAttribute('href', locale.prefix + '/status/');
      expect((await new AxeBuilder({ page }).include('main').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()).violations).toEqual([]);

      await page.keyboard.press('Tab');
      await expect(page.locator('.skip-link')).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(main).toBeFocused();
      await page.keyboard.press('Tab'); // Homepage
      await page.keyboard.press('Tab'); // Use cases
      await page.keyboard.press('Tab'); // Support
      await expect(contact).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(origin + locale.prefix + '/contact/#customer-support');
    } finally { await app.close(); }
  });
}
