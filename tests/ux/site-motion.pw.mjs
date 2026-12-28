import { expect, test } from '@playwright/test';
import { startSite } from '../../tools/ux-site.mjs';
import { prepareContext } from './fixtures.mjs';

const publicBase = app => app.base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk');

test('The Danish story rail supports keyboard navigation without moving the page sideways', async ({ page, context }) => {
  const app = await startSite();
  try {
    await prepareContext(context, app.base);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(publicBase(app) + 'da/stories/');
    const track = page.locator('#story-track');
    const previous = page.getByRole('button', { name: 'Forrige historie' });
    const next = page.getByRole('button', { name: 'Næste historie' });
    await expect(previous).toBeDisabled();
    await next.press('Enter');
    await expect.poll(() => track.evaluate(element => element.scrollLeft)).toBeGreaterThan(10);
    await expect(next).toBeFocused();
    await expect(previous).toBeEnabled();
    await previous.press('Enter');
    await expect(previous).toBeDisabled();
    await expect(track.locator('article')).toHaveCount(4);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  } finally { await app.close(); }
});

test('Homepage cases match the active title and open the story in the current language', async ({ page, context }, testInfo) => {
  const app = await startSite();
  try {
    await prepareContext(context, app.base);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const phone = testInfo.project.name === 'phone';
    const base = publicBase(app) + (phone ? 'da/' : '');
    const carouselRequests = [];
    page.on('request', request => {
      const { pathname } = new URL(request.url());
      if (['/js/story-carousel.js', '/css/home-story-carousel.css'].includes(pathname)) carouselRequests.push(pathname);
    });
    await page.goto(base);
    await expect(page.locator('.hero-media img')).toBeVisible();
    expect(carouselRequests).toHaveLength(0);
    await page.goto(base + '#stories');
    const gallery = page.locator('#stories');
    const next = gallery.getByRole('button', { name: phone ? 'Næste historie' : 'Next story' });
    const previous = gallery.getByRole('button', { name: phone ? 'Forrige historie' : 'Previous story' });
    const active = gallery.locator('[data-story-current]');
    const title = active.locator('.home-story-title');
    await expect(next).toBeVisible();
    expect(carouselRequests).toEqual(['/js/story-carousel.js', '/css/home-story-carousel.css']);
    await expect(previous).toBeDisabled();
    const firstTitle = (await title.innerText()).trim();
    expect(firstTitle).not.toBe('');
    const seen = new Set([firstTitle]);
    let current = firstTitle;
    for (let step = 0; step < 3; step += 1) {
      await next.press('Enter');
      await expect(title).not.toHaveText(current);
      const name = (await title.innerText()).trim();
      expect(name).not.toBe('');
      expect(seen.has(name)).toBe(false);
      seen.add(name);
      current = name;
      await expect(gallery.getByRole('status')).toHaveText(name);
      await expect(title).toHaveCSS('animation-name', 'none');
    }
    await expect(next).toBeDisabled();
    await expect(next).toBeFocused();
    await previous.click();
    await expect(title).not.toHaveText(firstTitle);
    const poster = active.locator('img');
    await expect.poll(() => poster.evaluate(img => img.naturalWidth)).toBe(phone ? 768 : 1120);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    await active.click();
    await expect(page).toHaveURL(base + 'stories/the-shipment/');
  } finally { await app.close(); }
});

test('The illustrated Workslip handoffs remain readable with or without motion', async ({ page, context }, testInfo) => {
  const app = await startSite();
  try {
    await prepareContext(context, app.base);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto(publicBase(app) + 'stories/the-job/');
    const heading = page.locator('.workslip-scroll-story .section-head');
    const handoffs = page.locator('.workslip-scroll-story .workslip-step');
    await expect(handoffs).toHaveCount(3);
    await handoffs.nth(1).evaluate(element => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await expect(handoffs.nth(1)).toHaveClass(/is-visible/);
    if (testInfo.project.name === 'desktop') await expect(heading).toBeInViewport();

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(handoffs.nth(1)).toHaveCSS('animation-name', 'none');
    await expect(handoffs.nth(1)).toHaveCSS('opacity', '1');
  } finally { await app.close(); }
});

test('All story links and the homepage poster work without JavaScript', async ({ page, browser }) => {
  const app = await startSite();
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: page.viewportSize() });
  try {
    await prepareContext(context, app.base);
    const view = await context.newPage();
    await view.goto(publicBase(app) + 'da/stories/');
    await expect(view.locator('.story-carousel-controls')).toBeHidden();
    for (const link of await view.locator('#story-track').getByRole('link').all()) await expect(link).toBeVisible();
    await expect(view.locator('#story-track').getByRole('link')).toHaveCount(4);
    await view.goto(publicBase(app) + 'da/');
    await expect(view.locator('.hero-media img')).toBeVisible();
    await expect(view.locator('.hero-media video')).toBeHidden();
    await expect(view.locator('.hero-media-play')).toBeHidden();
    const gallery = view.locator('#stories');
    await expect(gallery.locator('.story-carousel-controls')).toBeHidden();
    const homepageStories = gallery.getByRole('link');
    await expect(homepageStories).toHaveCount(4);
    for (const link of await homepageStories.all()) await expect(link).toBeVisible();
  } finally { await context.close(); await app.close(); }
});
