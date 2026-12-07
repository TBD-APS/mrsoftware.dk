import { expect, test } from '@playwright/test';
import { startSite } from '../../tools/ux-site.mjs';
import { prepareContext } from './fixtures.mjs';

const publicBase = base => base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk');

test('The homepage answers buyer questions in both languages', async ({ page, context }) => {
  const app = await startSite();
  try {
    await prepareContext(context, app.base);
    for (const [locale, question, answer] of [
      ['', 'Do we have to replace our ERP or transport system?', 'We connect to the systems you already use.'],
      ['da/', 'Skal vi udskifte vores ERP- eller transportsystem?', 'Vi forbinder de systemer, I allerede bruger.'],
    ]) {
      await page.goto(publicBase(app.base) + locale + '#questions');
      await expect(page.locator('#questions-heading')).toBeInViewport();
      await expect(page.locator('#questions details')).toHaveCount(5);
      const item = page.locator('#questions details').filter({ hasText: question });
      await expect(item.locator('p')).toBeHidden();
      await item.locator('summary').click();
      await expect(item.locator('p')).toContainText(answer);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    }
  } finally {
    await app.close();
  }
});
