import {test, expect} from '@playwright/test';
import {startSite} from '../../tools/ux-site.mjs';
import {prepareContext} from './fixtures.mjs';

for (const language of ['en', 'da']) {
  test(`${language}: explore a story and request a demo from the consolidated homepage`, async ({page, context}) => {
    const app = await startSite();
    try {
      await prepareContext(context, app.base);
      await page.emulateMedia({reducedMotion: 'reduce'});
      const base = app.base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk') + (language === 'da' ? 'da/' : '');
      await page.goto(base);
      await expect(page.locator('.hero .hero-actions a')).toHaveCount(2);
      await expect(page.locator('.hero-demo-link a')).toHaveAttribute('href', '/' + (language === 'da' ? 'da/' : '') + 'demo/#mini-demo');

      // Existing shared section addresses still lead to useful visible content.
      await page.goto(base + '#use-cases');
      await expect(page.locator('#solutions-heading')).toBeInViewport();
      await page.goto(base + '#stories');
      await expect(page.locator('#stories-heading')).toBeInViewport();
      await page.locator('#stories a[href$="/stories/the-offer/"]').click();
      await expect(page).toHaveURL(base + 'stories/the-offer/');
      await expect(page.locator('h1')).toBeInViewport();
      await page.goBack();
      await expect(page).toHaveURL(base + '#stories');

      await page.goto(base + '#get-started-cta');
      await page.reload();
      await expect(page.locator('#contact-heading')).toBeInViewport();
      await page.locator('#contact .button-primary').click();
      await expect(page).toHaveURL(base + 'contact/#book-demo');
      await expect(page.locator('#book-demo-form')).toBeInViewport();
      await page.goBack();
      await expect(page).toHaveURL(base + '#get-started-cta');
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    } finally {await app.close();}
  });
}
