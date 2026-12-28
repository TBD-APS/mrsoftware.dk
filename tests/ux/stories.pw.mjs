import { test, expect } from '@playwright/test';
import { startSite } from '../../tools/ux-site.mjs';
import { prepareContext } from './fixtures.mjs';

const stories = [
  ['/stories/the-offer/', 'The offer'],
  ['/stories/the-job/', 'The job'],
  ['/stories/the-shipment/', 'The shipment'],
  ['/stories/the-choices/', 'The choices'],
];

test('Each story opens from its name and stays put on reload', async ({ page, context }) => {
  const app = await startSite();
  try {
    await prepareContext(context, app.base);
    const base = app.base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk');
    await page.goto(base + 'stories/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('main')).toContainText('not a quote from a named customer');

    for (const [path, name] of stories) {
      await page.goto(base + 'stories/');
      await page.locator('.uses').getByRole('link', { name, exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`${path}$`));
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      if (path === '/stories/the-job/') {
        await expect(page.locator('.workslip-step')).toHaveCount(3);
        for (const shot of await page.locator('.workslip-step img').all()) {
          await shot.scrollIntoViewIfNeeded();
          await expect.poll(() => shot.evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true);
        }
        // Workslip is a customer story now: the story asks for a walkthrough and links to no product page.
        await expect(page.locator('.story-walkthrough-cta a[href="/contact/#book-demo"]')).toBeVisible();
        await expect(page.locator('main a[href*="workslip"]')).toHaveCount(0);
        await page.getByRole('link', {name:'Dansk', exact:true}).click();
        await expect(page.locator('html')).toHaveAttribute('lang', 'da');
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await page.goBack();
      } else if (path === '/stories/the-shipment/') {
        await page.locator('.language-switch').click();
        await expect(page.locator('html')).toHaveAttribute('lang', 'da');
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await page.locator('.language-switch').click();
      } else {
        await expect(page.locator('main')).toContainText('not a measured saving');
      }
      if (path === '/stories/the-offer/') {
        await expect(page.getByRole('region', { name: 'See also' }).getByRole('link', { name: /The job/ })).toHaveAttribute('href', '/stories/the-job/');
      }
      await page.reload();
      await expect(page).toHaveURL(new RegExp(`${path}$`));
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    }
  } finally {
    await app.close();
  }
});
