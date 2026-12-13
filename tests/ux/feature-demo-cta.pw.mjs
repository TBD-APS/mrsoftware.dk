import { test, expect } from '@playwright/test';
import { startSite } from '../../tools/ux-site.mjs';
import { prepareContext } from './fixtures.mjs';

const promptSelector = '.feature-demo-cta';
const featureUrl = 'products/shippy/#product-features';

async function freezeClock(page) {
  await page.clock.install({ time: new Date('2026-12-12T12:00:00Z') });
  await page.clock.pauseAt(new Date('2026-12-12T12:01:00Z'));
}

async function readFeatures(page) {
  await expect.poll(() => page.evaluate(() => Boolean(document.querySelector('link[href="/css/feature-demo-cta.css"]')?.sheet))).toBe(true);
  await page.locator('#product-features').evaluate(section => section.scrollIntoView({ behavior: 'instant' }));
  await page.keyboard.press('Shift');
}

test('feature demo prompt appears after active reading and opens the existing localised form', async ({ page, context }, testInfo) => {
  const site = await startSite();
  const phone = testInfo.project.name === 'phone';
  const locale = phone ? 'da/' : '';
  const base = site.base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk');
  const url = base + locale + featureUrl;
  const prompt = page.locator(promptSelector);
  const face = prompt.locator('.feature-demo-face');
  const pupils = face.locator('.feature-demo-pupils');
  const link = prompt.getByRole('link', { name: phone ? 'Book en demo' : 'Book a demo' });
  const close = prompt.getByRole('button', { name: phone ? 'Luk demo-invitationen' : 'Dismiss demo prompt' });
  const writes = [];
  page.on('request', request => { if (request.method() === 'POST') writes.push(request.url()); });
  try {
    await prepareContext(context, site.base);
    if (phone) await page.setViewportSize({ width: 320, height: 740 });
    await freezeClock(page);
    await page.goto(url);
    await page.clock.fastForward(90_000);
    await expect(prompt).toHaveCount(0);

    await readFeatures(page);
    const previousFocus = await page.evaluateHandle(() => document.activeElement);
    await page.clock.fastForward(44_999);
    await expect(prompt).toHaveCount(0);
    await page.clock.fastForward(1);
    await expect(link).toBeVisible();
    await expect(page).toHaveURL(url);
    expect(await page.evaluate(previous => document.activeElement === previous, previousFocus)).toBe(true);
    expect(await face.getAttribute('aria-hidden')).toBe('true');

    const viewport = page.viewportSize();
    const box = await prompt.boundingBox();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width + 1);
    expect(viewport.width - box.x - box.width).toBeCloseTo(12, 0);
    expect(viewport.height - box.y - box.height).toBeCloseTo(12, 0);
    for (const control of [link, close]) {
      const target = await control.boundingBox();
      expect(target.width).toBeGreaterThanOrEqual(44);
      expect(target.height).toBeGreaterThanOrEqual(44);
    }

    if (phone) {
      await expect(prompt).not.toHaveAttribute('data-signal');
      await page.touchscreen.tap(25, 270);
      await expect(pupils).toHaveCSS('transform', 'none');
    } else {
      await expect(prompt).toHaveAttribute('data-signal', '');
      await expect.poll(() => face.evaluate(node => getComputedStyle(node, '::after').animationName)).toBe('feature-demo-signal');
      await page.mouse.move(100, 150);
      const direction = await face.evaluate(node => [parseFloat(node.style.getPropertyValue('--look-x')), parseFloat(node.style.getPropertyValue('--look-y'))]);
      expect(direction[0]).toBeLessThan(0);
      expect(direction[1]).toBeLessThan(0);
      expect(Math.hypot(...direction)).toBeLessThanOrEqual(2.01);
      await page.mouse.move(viewport.width - 1, viewport.height - 1);
      expect(await face.evaluate(node => parseFloat(node.style.getPropertyValue('--look-x')))).toBeGreaterThan(0);
    }
    await testInfo.attach('Feature demo prompt', { body: await page.screenshot(), contentType: 'image/png' });
    await expect(prompt).not.toHaveAttribute('data-signal');

    if (phone) await link.tap();
    else {
      await page.locator('.site-footer a').last().evaluate(node => node.focus({ preventScroll: true }));
      await page.keyboard.press('Tab');
      await expect(link).toBeFocused();
      await expect(link).toHaveCSS('outline-style', 'solid');
      await page.keyboard.press('Tab');
      await expect(close).toBeFocused();
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.press('Enter');
    }
    await expect(page).toHaveURL(base + locale + 'contact/#book-demo-shippy');
    await expect(page.locator('#book-demo-form')).toBeVisible();
    await expect(page.locator('#book-product')).toHaveValue('shippy');
    await page.locator('#book-email').focus();
    await page.clock.fastForward(90_000);
    await expect(prompt).toHaveCount(0);
    expect(writes).toEqual([]);

    await page.goto(base + locale + 'products/workslip/#product-features');
    await page.keyboard.press('Shift');
    await page.clock.fastForward(90_000);
    await expect(prompt).toHaveCount(0);
    await expect(page.locator('link[href="/css/feature-demo-cta.css"]')).toHaveCount(0);
  } finally { await site.close(); }
});

test('feature demo prompt waits for visible reading, gives the price builder space, and can be dismissed', async ({ page, context }) => {
  const site = await startSite();
  const base = site.base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk');
  const prompt = page.locator(promptSelector);
  const builder = page.locator('#supply-chain-offer');
  try {
    await prepareContext(context, site.base, { tagChoice: null });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await freezeClock(page);
    await page.goto(base + 'products/shippy/');
    await readFeatures(page);
    await expect(page.locator('.tag-choice')).toBeVisible();
    await page.clock.fastForward(90_000);
    await expect(prompt).toHaveCount(0);
    await page.getByRole('button', { name: 'Only necessary' }).click();

    await builder.evaluate(section => section.scrollIntoView({ behavior: 'instant' }));
    await page.clock.fastForward(90_000);
    await expect(prompt).toHaveCount(0);
    await page.locator('.product-section-links a[href="#product-features"]').click();
    await expect(page).toHaveURL(base + featureUrl);

    await page.locator('#product-features').evaluate(section => {
      const form = document.createElement('form');
      form.id = 'test-feature-form';
      const input = document.createElement('input');
      form.append(input);
      section.prepend(form);
      input.focus({ preventScroll: true });
    });
    await page.clock.fastForward(90_000);
    await expect(prompt).toHaveCount(0);
    await page.locator('#test-feature-form').evaluate(form => form.remove());

    await page.evaluate(() => {
      const dialog = document.createElement('dialog');
      dialog.textContent = 'Website overlay';
      document.body.append(dialog);
      dialog.showModal();
    });
    await page.clock.fastForward(90_000);
    await expect(prompt).toHaveCount(0);
    await page.locator('dialog').evaluate(dialog => dialog.remove());

    const setHidden = hidden => page.evaluate(value => {
      Object.defineProperty(document, 'hidden', { configurable: true, value });
      document.dispatchEvent(new Event('visibilitychange'));
    }, hidden);
    await page.clock.fastForward(30_000);
    await setHidden(true);
    await page.clock.fastForward(90_000);
    await expect(prompt).toHaveCount(0);
    await setHidden(false);
    await page.clock.fastForward(44_999);
    await expect(prompt).toHaveCount(0);
    await page.clock.fastForward(1);
    await expect(prompt).toBeVisible();
    await expect(prompt).not.toHaveAttribute('data-signal');
    await page.mouse.move(100, 150);
    await expect(prompt.locator('.feature-demo-pupils')).toHaveCSS('transform', 'none');

    await builder.evaluate(section => section.scrollIntoView({ behavior: 'instant' }));
    await expect(prompt).toBeHidden();
    await expect(builder.getByRole('heading', { level: 2 })).toBeInViewport();
    await readFeatures(page);
    await expect(prompt).toBeVisible();
    await prompt.getByRole('button', { name: 'Dismiss demo prompt' }).click();
    await page.clock.fastForward(90_000);
    await expect(prompt).toHaveCount(0);
    await page.reload();
    await page.clock.fastForward(90_000);
    await expect(prompt).toHaveCount(0);
  } finally { await site.close(); }
});

async function showGeneralPrompt(page) {
  const prompt = page.locator(promptSelector);
  await expect.poll(() => page.evaluate(() => Boolean(document.querySelector('link[href="/css/feature-demo-cta.css"]')?.sheet))).toBe(true);
  await page.keyboard.press('Shift');
  await page.clock.fastForward(44_999);
  await expect(prompt).toHaveCount(0);
  await page.clock.fastForward(1);
  const link = prompt.getByRole('link', { name: 'Book a demo' });
  await expect(link).toBeVisible();
  const booking = await link.evaluate(node => {
    const address = new URL(node.href);
    return { pathname: address.pathname, hash: address.hash };
  });
  expect(booking).toEqual({ pathname: '/contact/', hash: '#book-demo' });
  return link;
}

test('feature demo prompt appears on every page, once per tab', async ({ page, context }) => {
  const site = await startSite();
  const base = site.base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk');
  const prompt = page.locator(promptSelector);
  try {
    await prepareContext(context, site.base);
    await freezeClock(page);
    await page.goto(base);
    const link = await showGeneralPrompt(page);
    await link.click();
    await expect(page).toHaveURL(base + 'contact/#book-demo');
    await expect(page.locator('#book-demo-form')).toBeVisible();
    await expect(page.locator('#book-product')).toHaveValue('');
    await page.clock.fastForward(90_000);
    await expect(prompt).toHaveCount(0);

    await page.goto(base + 'products/producey/#planned-workflow');
    await page.keyboard.press('Shift');
    await page.clock.fastForward(90_000);
    await expect(prompt).toHaveCount(0);
    await expect(page.locator('link[href="/css/feature-demo-cta.css"]')).toHaveCount(0);

    await context.addInitScript(() => sessionStorage.removeItem('mr-software-feature-demo-shown'));
    await page.reload();
    await showGeneralPrompt(page);
    for (const path of ['demo/operations/', 'privacy-policy/', 'missing-page/']) {
      await page.goto(base + path);
      await showGeneralPrompt(page);
    }
  } finally { await site.close(); }
});
