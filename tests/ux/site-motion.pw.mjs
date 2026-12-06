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

test('The illustrated Workslip handoffs remain readable with or without motion', async ({ page, context }, testInfo) => {
  const app = await startSite();
  try {
    await prepareContext(context, app.base);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto(publicBase(app) + 'stories/the-job/');
    const heading = page.locator('.workslip-scroll-story .section-head');
    const handoffs = page.locator('.workslip-scroll-story .workslip-step');
    await expect(handoffs).toHaveCount(3);
    await expect(heading).toHaveCSS('position', testInfo.project.name === 'desktop' ? 'sticky' : 'static');
    await handoffs.nth(1).evaluate(element => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await expect(handoffs.nth(1)).toHaveClass(/is-visible/);
    if (testInfo.project.name === 'desktop') await expect(heading).toBeInViewport();

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(heading).toHaveCSS('position', 'static');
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
  } finally { await context.close(); await app.close(); }
});
