import { test, expect } from '@playwright/test';
import { startSite } from '../../tools/ux-site.mjs';
import { prepareContext } from './fixtures.mjs';

const stories = [
  ['/stories/the-offer/', 'The offer', /From a WhatsApp request to an offer for review/],
  ['/stories/the-job/', 'The job', /From paper jobs to a record the office can find/],
  ['/stories/the-shipment/', 'The shipment', /Will both containers be here on Friday/],
  ['/stories/the-choices/', 'The choices', /Why the work stays in the tools you use/],
];

test('Each story opens from its name and stays put on reload', async ({ page, context }) => {
  const app = await startSite();
  try {
    await prepareContext(context, app.base);
    const base = app.base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk');
    await page.goto(base + 'stories/');
    await expect(page.getByRole('heading', { level: 1, name: 'See how the work moves from person to person.' })).toBeVisible();
    await expect(page.locator('main')).toContainText('not a quote from a named customer');

    for (const [path, name, heading] of stories) {
      await page.goto(base + 'stories/');
      await page.locator('.uses').getByRole('link', { name, exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`${path}$`));
      await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
      if (path === '/stories/the-job/') {
        await expect(page.locator('.workslip-step')).toHaveCount(3);
        for (const shot of await page.locator('.workslip-step img').all()) {
          await shot.scrollIntoViewIfNeeded();
          await expect.poll(() => shot.evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true);
        }
        // Workslip is a customer story now: the story asks for a walkthrough and links to no product page.
        await expect(page.locator('.story-walkthrough-cta').getByRole('link', { name: 'Request a walkthrough' })).toHaveAttribute('href', '/contact/#book-demo');
        await expect(page.locator('main a[href*="workslip"]')).toHaveCount(0);
        await page.getByRole('link', {name:'Dansk', exact:true}).click();
        await expect(page.getByRole('heading', {name: 'Fra papirsager til dokumentation, kontoret kan finde'})).toBeVisible();
        await page.goBack();
      } else if (path === '/stories/the-shipment/') {
        await expect(page.locator('main')).toContainText('decided against buying it');
        await page.locator('.language-switch').click();
        await expect(page.getByRole('heading', { level: 1, name: 'Kommer begge containere på fredag?' })).toBeVisible();
        await expect(page.locator('main')).toContainText('valgte ikke at købe løsningen');
        await page.locator('.language-switch').click();
      } else {
        await expect(page.locator('main')).toContainText('not a measured saving');
      }
      if (path === '/stories/the-offer/') {
        await expect(page.getByRole('region', { name: 'See also' }).getByRole('link', { name: /The job/ })).toHaveAttribute('href', '/stories/the-job/');
      }
      await page.reload();
      await expect(page).toHaveURL(new RegExp(`${path}$`));
      await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
    }
  } finally {
    await app.close();
  }
});
