import { expect, test } from '@playwright/test';
import { startSite } from '../../tools/ux-site.mjs';
import { prepareContext } from './fixtures.mjs';

const publicBase = app => app.base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk');
const pages = [
  { path: '', team: 'Meet the team' },
  { path: 'da/', team: 'Mød holdet' },
];

// The story gallery loads its script as the visitor nears it. The page must already hold the gallery's
// final size, or a jump from the top to a section further down lands short of its heading.
for (const { path, team } of pages) {
  test(`Loading the story gallery keeps every section below it in place (/${path})`, async ({ page, context }) => {
    const app = await startSite();
    try {
      await prepareContext(context, app.base, { smoothScroll: true });
      // Smooth scrolling is on, as for most visitors, so the jump passes the gallery on its way down.
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.goto(publicBase(app) + path);
      await page.evaluate(() => document.fonts.ready);
      const gallery = page.locator('#stories');
      await expect(gallery).not.toHaveAttribute('data-carousel-ready');
      const before = await page.evaluate(() => ({
        height: document.documentElement.scrollHeight,
        team: document.getElementById('who').getBoundingClientRect().top + scrollY,
      }));
      const settled = () => expect.poll(async () => {
        const first = await page.evaluate(() => scrollY);
        await page.waitForTimeout(150);
        return first === await page.evaluate(() => scrollY);
      }).toBe(true);

      // A jump from the top lands with the section's top under the header.
      await page.locator('.company-jump-links').getByRole('link', { name: team }).click();
      // Wait for the landing itself: a browser that stops drawing for a moment also stands still.
      const distance = () => page.locator('#who').evaluate(section =>
        Math.abs(section.getBoundingClientRect().top - parseFloat(getComputedStyle(section).scrollMarginTop)));
      await expect.poll(distance).toBeLessThanOrEqual(2);
      await settled();
      expect(await distance()).toBeLessThanOrEqual(2);
      await expect(page.locator('#who-heading')).toBeInViewport();

      // Whether or not that jump woke the gallery, scrolling past it must not move anything below it.
      await gallery.evaluate(section => section.scrollIntoView({ block: 'center', behavior: 'instant' }));
      await expect(gallery).toHaveAttribute('data-carousel-ready', '');
      await expect(gallery.locator('#home-story-track img')).toHaveCount(4);
      await expect(gallery.locator('.story-carousel-controls')).toBeVisible();
      expect(await page.evaluate(() => ({
        height: document.documentElement.scrollHeight,
        team: document.getElementById('who').getBoundingClientRect().top + scrollY,
      }))).toEqual(before);
    } finally { await app.close(); }
  });
}

test('A story gallery that cannot load gives its reserved space back', async ({ page, context }) => {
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
    const track = page.locator('#home-story-track');
    await expect(track.getByRole('link')).toHaveCount(4);
    // Only the plain links remain: at most two rows of 44px links on a phone.
    expect(await track.evaluate(element => element.getBoundingClientRect().height)).toBeLessThanOrEqual(100);
  } finally { await app.close(); }
});
