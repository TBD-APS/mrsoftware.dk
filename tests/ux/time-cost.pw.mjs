import { expect, test } from '@playwright/test';
import { startSite } from '../../tools/ux-site.mjs';
import { prepareContext } from './fixtures.mjs';

const publicBase = base => base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk');
const languages = [
  { locale: '', results: ['33', '54', '40'], moved: ['1,000', '167', '200'], cta: 'Show us the task', target: '/contact/#book-demo' },
  { locale: 'da/', results: ['33', '54', '40'], moved: ['1.000', '167', '200'], cta: 'Vis os opgaven', target: '/da/contact/#book-demo' },
];

for (const language of languages) {
  test(`Work out the time a manual task takes (${language.locale || 'en'})`, async ({ page, context }) => {
    const app = await startSite();
    try {
      await prepareContext(context, app.base);
      await page.goto(publicBase(app.base) + language.locale);
      const calculator = page.locator('#time-cost [data-time-cost]');
      await calculator.scrollIntoViewIfNeeded();
      const results = calculator.locator('[data-time-cost-result]');
      await expect(results).toHaveText(language.results);

      // 1,000 times a month at 10 minutes: 167 hours a month and 200 hours a year per minute cut.
      await calculator.locator('#time-cost-count').fill('1000');
      await expect(calculator.locator('[data-time-cost-show="count"]')).toHaveText(language.moved[0]);
      await expect(results.first()).toHaveText(language.moved[1]);
      await expect(results.last()).toHaveText(language.moved[2]);
      // Below ten hours the result keeps one decimal in the page's own number format.
      await calculator.locator('#time-cost-count').fill('500');
      await calculator.locator('#time-cost-minutes').fill('1');
      await expect(results.first()).toHaveText(language.locale ? '8,3' : '8.3');

      // Without the visitor's tag choice, the calculator creates no analytics queue.
      expect(await page.evaluate(() => 'dataLayer' in window)).toBe(false);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);

      await calculator.getByRole('link', { name: language.cta }).click();
      await expect(page).toHaveURL(publicBase(app.base).replace(/\/$/, '') + language.target);
      await expect(page.locator('#book-demo-form')).toBeInViewport();
    } finally {
      await app.close();
    }
  });
}

test('The calculator reports one anonymous use after the visitor allows tags', async ({ page, context }) => {
  const app = await startSite();
  try {
    await prepareContext(context, app.base);
    await page.goto(publicBase(app.base));
    await page.evaluate(() => { window.dataLayer = []; });
    const count = page.locator('#time-cost-count');
    await count.scrollIntoViewIfNeeded();
    await count.fill('400');
    await count.fill('600');
    expect(await page.evaluate(() => window.dataLayer)).toEqual([{ event: 'time_calculator_used' }]);
  } finally {
    await app.close();
  }
});
