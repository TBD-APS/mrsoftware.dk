import { expect, test } from '@playwright/test';
import { startSite } from '../../tools/ux-site.mjs';
import { prepareContext } from './fixtures.mjs';

const publicBase = app => app.base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk');
const pages = [
  { path: '', team: '#who' },
  { path: 'da/', team: '#who' },
];

for (const { path, team } of pages) {
  test(`the story gallery loads and a jump still reaches the team (/${path})`, async ({ page, context }) => {
    const app = await startSite();
    try {
      await prepareContext(context, app.base);
      await page.goto(publicBase(app) + path);
      const gallery = page.locator('#stories');
      await gallery.scrollIntoViewIfNeeded();
      await expect(gallery).toHaveAttribute('data-carousel-ready', '');
      await expect(gallery.locator('#home-story-track img')).toHaveCount(4);
      await expect(gallery.locator('.story-carousel-controls')).toBeVisible();
      await page.locator(`.company-jump-links a[href="${team}"]`).click();
      await expect(page.locator('#who-heading')).toBeInViewport();
    } finally { await app.close(); }
  });
}

test('A story gallery that cannot load still leaves the story links', async ({ page, context }) => {
  const app = await startSite();
  try {
    await prepareContext(context, app.base);
    await page.route('**/js/story-carousel.js', route => route.abort());
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(publicBase(app));
    const gallery = page.locator('#stories');
    await gallery.scrollIntoViewIfNeeded();
    await expect(gallery).toHaveAttribute('data-carousel-static', '');
    await expect(gallery.locator('.story-carousel-controls')).toBeHidden();
    await expect(page.locator('#home-story-track').getByRole('link')).toHaveCount(4);
  } finally { await app.close(); }
});
