import { expect, test } from '@playwright/test';
import { startSite } from '../../tools/ux-site.mjs';
import { prepareContext } from './fixtures.mjs';

const publicBase = app => app.base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk');

test('Touch starts the shared button response before release and cancels without following the link', async ({ page, context, isMobile }) => {
  test.skip(!isMobile, 'Requires touch input');
  const app = await startSite();
  try {
    await prepareContext(context, app.base);
    await page.goto(publicBase(app) + 'da/integrations/');
    const button = page.locator('.hero-actions a[href="#examples"]');
    await button.scrollIntoViewIfNeeded();
    const bounds = await button.boundingBox();
    const session = await context.newCDPSession(page);
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchStart', touchPoints: [{ x: Math.round(bounds.x + bounds.width / 2), y: Math.round(bounds.y + bounds.height / 2) }],
    });
    await expect(button).toHaveAttribute('data-touch-pressed', '');
    await expect(button).toHaveCSS('background-size', /^100% 100%/);
    await session.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
    await expect(button).not.toHaveAttribute('data-touch-pressed', '');
    await expect(page).not.toHaveURL(/#examples/);
    await button.tap();
    await expect(page).toHaveURL(/#examples$/);
    await expect(button).not.toHaveAttribute('data-touch-pressed', '');
  } finally { await app.close(); }
});

test('Public navigation marks the current page and highlights integration sections', async ({ page, context, isMobile }) => {
  const app = await startSite();
  try {
    await prepareContext(context, app.base);
    const mainMenu = page.locator('#main-nav');
    await page.goto(publicBase(app) + 'da/roadmap/');
    await expect(mainMenu.locator('a[href="/da/roadmap/"]')).toHaveAttribute('aria-current', 'page');
    // A page inside a section marks the section, and no menu item claims to be this page.
    await page.goto(publicBase(app) + 'da/demo/mobility/');
    await expect(mainMenu.locator('a[href="/da/demo/"]')).toHaveAttribute('aria-current', 'true');
    await expect(mainMenu.locator('a[aria-current="page"]')).toHaveCount(0);
    await page.goto(publicBase(app) + 'demo/roady/');
    await expect(mainMenu.locator('a[href="/demo/"]')).toHaveAttribute('aria-current', 'true');
    await page.goto(publicBase(app) + 'da/integrations/');
    await expect(mainMenu.locator('a[aria-current="page"]')).toHaveCount(0);
    if (isMobile) {
      await expect(mainMenu).toHaveJSProperty('inert', true);
      await page.getByRole('button', { name: 'Åbn menu' }).tap();
      await expect(mainMenu).toHaveCSS('opacity', '1');
      await expect(mainMenu).toHaveJSProperty('inert', false);
      await page.keyboard.press('Escape');
      await expect(mainMenu).toHaveJSProperty('inert', true);
      await expect(mainMenu).toBeHidden();
      await expect(page.getByRole('button', { name: 'Åbn menu' })).toBeFocused();
    }
    const sections = page.getByRole('navigation', { name: 'På denne side' });
    await sections.getByRole('link', { name: 'Eksempler med Excel og Outlook' }).click();
    await expect(sections.locator('a[aria-current="location"]')).toHaveText('Eksempler med Excel og Outlook');
    await page.locator('#categories').evaluate(section => section.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await expect(sections.locator('a[aria-current="location"]')).toHaveText('Det kan vi forbinde');
  } finally { await app.close(); }
});

test('Shippy presents all six steps with a sticky desktop overview and reduced-motion fallback', async ({ page, context, isMobile }) => {
  const app = await startSite();
  try {
    await prepareContext(context, app.base);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto(publicBase(app) + 'products/shippy/');
    const overview = page.locator('.shipment-story > .section-head');
    const steps = page.locator('.shipment-stages > li');
    await expect(steps.getByRole('heading')).toHaveText(['Purchase order', 'Review', 'Booking', 'Documents', 'Status', 'Delivery']);
    await expect(overview).toHaveCSS('position', isMobile ? 'static' : 'sticky');
    for (const index of [1, 4]) {
      await steps.nth(index).evaluate(element => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
      await expect(steps.nth(index)).toHaveClass(/is-visible/);
      if (!isMobile) await expect(overview).toBeInViewport();
    }
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(overview).toHaveCSS('position', 'static');
    await expect(steps.nth(4)).toHaveCSS('animation-name', 'none');
    await expect(steps.nth(4)).toHaveCSS('opacity', '1');
  } finally { await app.close(); }
});

test('The Shippy demo card lifts at focus and keeps the read-only and product routes', async ({ page }) => {
  const app = await startSite();
  try {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.addInitScript(() => {
      window.addEventListener('pagereveal', event => {
        document.documentElement.dataset.sharedImageTransition = String(Boolean(event.viewTransition));
      }, { once: true });
    });
    const demo = app.base.replace('dashboard.mrsoftware.dk', '127.0.0.1') + 'da/demo/';
    await page.goto(demo);
    const card = page.locator('#demo-shippy-card');
    await expect(card.locator('a[href="/da/demo/shippy/"]')).toBeVisible();
    const product = card.getByRole('link', { name: 'Se, hvordan Shippy virker' });
    await product.focus();
    await expect(card).toHaveCSS('translate', '0px -3px');
    await expect(page.locator('[data-shippy-transition]')).toHaveAttribute('media', 'not all');
    await product.click();
    await expect(page).toHaveURL(/\/da\/products\/shippy\/$/);
    await expect(page.locator('html')).toHaveAttribute('data-shared-image-transition', 'true');
    await expect(page.locator('[data-shippy-transition]')).toHaveAttribute('media', 'not all');

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(demo);
    await product.click();
    await expect(page).toHaveURL(/\/da\/products\/shippy\/$/);
    await expect(page.locator('html')).toHaveAttribute('data-shared-image-transition', 'false');
    await expect(page.locator('.hero-media img')).toHaveCSS('view-transition-name', 'none');
  } finally { await app.close(); }
});

test('The integration poster drifts with scroll and is static with reduced motion', async ({ page, context }) => {
  const app = await startSite();
  try {
    await prepareContext(context, app.base);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto(publicBase(app) + 'integrations/');
    const image = page.locator('.integration-parallax img');
    await expect(image).toHaveCSS('animation-name', 'integration-picture-drift');
    const before = await image.evaluate(element => getComputedStyle(element).transform);
    await image.evaluate(element => window.scrollTo({ top: scrollY + element.getBoundingClientRect().bottom - 50, behavior: 'instant' }));
    await expect.poll(() => image.evaluate(element => getComputedStyle(element).transform)).not.toBe(before);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(image).toHaveCSS('transform', 'none');
  } finally { await app.close(); }
});
