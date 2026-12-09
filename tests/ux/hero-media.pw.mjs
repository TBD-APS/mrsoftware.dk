import { expect, test } from '@playwright/test';
import { startSite } from '../../tools/ux-site.mjs';
import { prepareContext } from './fixtures.mjs';

const posterRoutes = [
  '', 'products/workslip/', 'products/shippy/', 'products/tradey/', 'products/roady/', 'products/producey/',
  'integrations/', 'demo/', 'stories/', 'stories/the-job/', 'stories/the-shipment/', 'stories/the-offer/',
  'stories/the-choices/', 'research/', 'roadmap/', 'cases/dansk-auto-logik/',
];
// The homepage plays its map film as a loop instead: tests/ux/hero-loop.pw.mjs.
const filmRoutes = ['products/workslip/', 'products/shippy/', 'products/roady/', 'integrations/'];

const publicBase = app => app.base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk');

for (const language of ['en', 'da']) {
  const prefix = language === 'da' ? 'da/' : '';

  test(`${language}: editorial heroes load only the appropriate static poster`, async ({ page, context }, testInfo) => {
    const app = await startSite();
    try {
      await prepareContext(context, app.base);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      const mediaRequests = [];
      page.on('request', request => {
        const { pathname } = new URL(request.url());
        if (pathname.startsWith('/assets/hero/editorial/')) mediaRequests.push(pathname);
      });
      const variant = testInfo.project.name === 'phone' ? 'compact' : 'wide';
      for (const route of posterRoutes) {
        mediaRequests.length = 0;
        await page.goto(publicBase(app) + prefix + route);
        const poster = page.locator('.hero-media img');
        await expect(poster).toBeVisible();
        await expect.poll(() => poster.evaluate(image => image.complete && image.naturalWidth > 0)).toBe(true);
        const storyImages = route === 'stories/'
          ? await page.locator('.story-card-image[loading="lazy"]').evaluateAll(images => images.map(image => new URL(image.src).pathname))
          : [];
        const heroRequests = mediaRequests.filter(path => !storyImages.includes(path));
        expect(heroRequests).toHaveLength(1);
        expect(heroRequests[0]).toMatch(new RegExp(`-${variant}\\.[a-f0-9]{12}\\.webp$`));
        await expect(page.locator('main h1')).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
      }
    } finally { await app.close(); }
  });

  test(`${language}: short films play only after a keyboard action and can be retried`, async ({ page, context }) => {
    const app = await startSite();
    const film = '**/assets/hero/editorial/*.mp4';
    try {
      await prepareContext(context, app.base);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      const label = language === 'da' ? 'Afspil det korte klip' : 'Play the short film';
      const errorMessage = language === 'da' ? 'Klippet kunne ikke afspilles. Prøv igen.' : 'The clip could not be played. Try again.';
      for (const route of filmRoutes) {
        await page.goto(publicBase(app) + prefix + route);
        const play = page.getByRole('button', { name: label });
        const video = page.locator('.hero-media video');
        await expect(video).toBeHidden();
        await expect(video).not.toHaveAttribute('src', /./);
        await expect(page.locator('#hero-film-caption')).toBeVisible();
        if (route === 'integrations/') {
          await context.route(film, failure => failure.abort(), { times: 1 });
          await play.press('Enter');
          await expect(page.locator('.hero-media-error')).toHaveText(errorMessage);
          await expect(play).toBeEnabled();
          await expect(page.locator('.hero-media img')).toBeVisible();
        }
        await play.press('Enter');
        await expect(video).toBeVisible();
        await expect(video).toBeFocused();
        await expect.poll(() => video.evaluate(element => element.currentTime)).toBeGreaterThan(0);
        expect(await video.evaluate(element => ({
          controls: element.controls, muted: element.muted, loop: element.loop, autoplay: element.autoplay,
        }))).toEqual({ controls: true, muted: true, loop: false, autoplay: false });
      }
    } finally { await app.close(); }
  });
}

test('the localized poster and existing actions work with JavaScript disabled', async ({ browser, page }) => {
  const app = await startSite();
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: page.viewportSize() });
  try {
    await prepareContext(context, app.base);
    const view = await context.newPage();
    await view.goto(publicBase(app) + 'da/products/workslip/');
    await expect(view.locator('.hero-media img')).toBeVisible();
    await expect(view.locator('.hero-media video')).toBeHidden();
    await expect(view.locator('.hero-media-play')).toBeHidden();
    await expect(view.locator('.hero-actions a[href="https://app.mrsoftware.dk/"]')).toBeVisible();
    await expect(view.locator('.hero-actions a[href="/da/contact/#book-demo"]')).toBeVisible();
  } finally { await context.close(); await app.close(); }
});
