import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { createAzurePublicOrigin } from '../../tools/azure-public-origin.mjs';
import { packageAzurePublic } from '../../tools/package-azure-public.mjs';

for (const [locale, path] of [
  ['en', '/'],
  ['da', '/da/'],
  ['sv', '/sv/'],
  ['de', '/de/'],
]) {
  test(`Azure homepage skeleton: ${locale} navigation, proof and bookmarks and local modules`, async ({ page, isMobile }) => {
    const temp = await mkdtemp(join(tmpdir(), 'public-home-browser-'));
    const bundle = join(temp, 'bundle');
    let server;
    try {
      await packageAzurePublic(bundle, undefined, { profile: 'minimum' });
      server = createAzurePublicOrigin(bundle, { profile: 'minimum' });
      server.listen(0, '127.0.0.1');
      await once(server, 'listening');
      const origin = 'http://127.0.0.1:' + server.address().port;
      const external = [];
      page.on('request', request => {
        if (new URL(request.url()).origin !== origin) external.push(request.url());
      });
      const response = await page.goto(origin + path);
      expect(response.status()).toBe(200);
      // The cookie question asks first, over the page; nothing loads from Meta or anywhere else before Accept.
      const question = page.getByRole('dialog', { name: 'Cookies' });
      await expect(question).toBeVisible();
      expect((await new AxeBuilder({ page }).include('#consent').withTags(['wcag2a', 'wcag2aa']).analyze()).violations).toEqual([]);
      await question.locator('[data-consent="necessary"]').click();
      await expect(question).toBeHidden();
      await expect(page.locator('#hero img')).toBeVisible();
      await expect(page.locator('#hero h1')).toBeVisible();
      await expect(page.locator('#products .journey-picker > div .minimum-bullets li')).toHaveCount(3);
      const nav = page.locator('nav').first();
      await expect(nav.locator('a[href$="#holdet"], a[href$="#contact"]')).toHaveCount(2);
      await nav.locator('summary').click();
      await expect(nav.locator('a[href*="/products/"], a[href$="#products"], a[href$="#holdet"], a[href$="#contact"]')).toHaveCount(7);
      await nav.locator('a[href$="#products"]').click();
      expect(new URL(page.url()).hash).toBe('#products');
      await expect(page.locator('#products h2')).toBeInViewport();
      await nav.locator('summary').click();
      await nav.locator('a[href$="#holdet"]').click();
      expect(new URL(page.url()).hash).toBe('#holdet');
      await expect(page.locator('#holdet h2')).toBeInViewport();
      await nav.locator('summary').click();
      await nav.locator('a[href$="#contact"]').click();
      expect(new URL(page.url()).hash).toBe('#contact');
      await expect(page.locator('#contact h2')).toBeInViewport();
      await expect(page.locator('#undervejs')).toBeVisible();
      await expect(page.locator('#fremme')).toBeVisible();
      await expect(page.locator('#start')).toBeVisible();
      // Every picture in the page's content is a real one that loads.
      const pictures = page.locator('main img');
      await expect(pictures).toHaveCount(9);
      for (const picture of await pictures.all()) {
        // Two pictures drift slowly, so do not wait for them to stand still.
        await picture.evaluate(image => image.scrollIntoView());
        await expect.poll(() => picture.evaluate(image => image.complete && image.naturalWidth > 0)).toBe(true);
      }
      // The parcel's four pictures, from packed to handed over.
      expect(await page.locator('.minimum-journey-image').evaluateAll(images => images.map(image => image.currentSrc.split('/').pop())))
        .toEqual(['ready', 'transit', 'ramp', 'received'].map(name => name + (isMobile ? '-mobile.webp' : '.webp')));
      await expect(page.locator('.minimum-flow')).toBeVisible();
      await page.locator('.minimum-motion-toggle').check();
      await expect(page.locator('.minimum-motion-toggle')).toBeChecked();
      await expect(page.locator('#hero img')).toHaveCSS('animation-play-state', 'paused');
      await expect(page.locator('#holdet')).toContainText('Rasmus');
      await expect(page.locator('#holdet')).toContainText('Mahad');
      await expect(page.locator('#holdet')).toContainText('William');
      const portraitless = page.locator('#holdet li').filter({ hasNot: page.locator('img') });
      await expect(portraitless).toHaveCount(1);
      await expect(portraitless).toContainText('William');
      await expect(portraitless).toHaveCSS('border-top-style', 'solid');
      expect(await portraitless.evaluate(card => getComputedStyle(card).borderTopWidth)).toBe('1px');
      for (const [fragment, section] of [['solutions', 'products'], ['produkter', 'products'], ['kontakt', 'contact']]) {
        await page.goto(origin + path + '#' + fragment);
        await expect(page.locator('#' + section + ' h2')).toBeInViewport();
      }
      await expect(page.locator('#proof')).toContainText('Workslip');
      const subject = locale === 'en' ? 'Roady%20demo' : locale === 'de' ? 'Roady-Demo' : 'Roady-demo';
      await expect(page.locator('#demo a.button')).toHaveAttribute('href', path + 'contact/?product=roady');
      await expect(page.locator('#demo [data-email] a')).toHaveAttribute('href', 'mailto:wp@mrsoftware.dk?subject=' + subject);
      await expect(page.locator('iframe, form')).toHaveCount(0);
      // Let every script finish loading first, so a script added later would show here and in the request list.
      await page.waitForLoadState('networkidle');
      expect(await page.locator('script[src]').evaluateAll(scripts => scripts.map(script => script.getAttribute('src'))))
        .toEqual(['/js/consent.js', '/js/motion.js', '/js/homepage.js', '/js/agent-tools.js']);
      expect(external).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      expect(results.violations).toEqual([]);
      await page.goto(origin + path + 'products/tradey/');
      expect(await page.locator('.minimum-product h2').count()).toBeGreaterThanOrEqual(4);
      await expect(page.locator('.minimum-product .minimum-hero .minimum-bullets li')).toHaveCount(3);
      await expect(page.locator('.minimum-product .minimum-hero-stage')).toHaveCount(0);
      await expect(page.locator('main.minimum-product')).toHaveAttribute('data-product', 'Tradey');
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await expect(page.locator('.minimum-product h2').first()).toContainText('Tradey');
      await expect(page.locator('.minimum-flow')).toBeVisible();
      expect(await page.locator('script[src]').evaluateAll(scripts => scripts.map(script => script.getAttribute('src'))))
        .toEqual(['/js/consent.js', '/js/motion.js']);
      await page.waitForLoadState('networkidle');
      expect(external).toEqual([]);
      expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()).violations).toEqual([]);
    } finally {
      if (server) await new Promise(resolve => {
        server.close(resolve);
        // Chromium may leave a connection active after the accessibility scan.
        // This per-test server owns only loopback fixture traffic.
        server.closeAllConnections();
      });
      await rm(temp, { recursive: true, force: true });
    }
  });
}

test('Azure language switch lists every public language and opens that language home', async ({ page }) => {
  const temp = await mkdtemp(join(tmpdir(), 'public-home-languages-'));
  const bundle = join(temp, 'bundle');
  let server;
  try {
    await packageAzurePublic(bundle, undefined, { profile: 'minimum' });
    server = createAzurePublicOrigin(bundle, { profile: 'minimum' });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const origin = 'http://127.0.0.1:' + server.address().port;
    await page.goto(origin + '/');
    await page.locator('[data-consent="necessary"]').click();
    await expect(page.locator('.minimum-languages summary .minimum-flag')).toHaveCount(1);
    await page.locator('.minimum-languages summary').click();
    await expect(page.locator('.minimum-languages a')).toHaveCount(7);
    await expect(page.locator('.minimum-languages a .minimum-flag')).toHaveCount(7);
    await expect(page.locator('.minimum-languages a .minimum-flag').first()).toBeVisible();
    await page.locator('.minimum-languages a[lang="fi"]').click();
    await expect(page).toHaveURL(origin + '/fi/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'fi');
    await expect(page.locator('h1')).toBeVisible();
    await page.goto(origin + '/nl/privacy-policy/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'nl');
    await expect(page.locator('h1')).toBeVisible();
    await page.goto(origin + '/nb/sikkerhed-og-dataprivatliv/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'nb');
    await expect(page.locator('#security')).toBeVisible();
  } finally {
    if (server) await new Promise(resolve => {
      server.close(resolve);
      server.closeAllConnections();
    });
    await rm(temp, { recursive: true, force: true });
  }
});

test('Azure homepage keeps cards and team photos still when the visitor asks for reduced motion', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Hover is a desktop check.');
  const temp = await mkdtemp(join(tmpdir(), 'public-home-motion-'));
  const bundle = join(temp, 'bundle');
  let server;
  try {
    await packageAzurePublic(bundle, undefined, { profile: 'minimum' });
    server = createAzurePublicOrigin(bundle, { profile: 'minimum' });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const origin = 'http://127.0.0.1:' + server.address().port;
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(origin + '/da/');
    await page.locator('[data-consent="necessary"]').click();
    const card = page.locator('.minimum-product-card:visible').first();
    const photo = page.locator('.minimum-team img').first();
    await card.hover();
    await photo.hover();
    expect(await card.evaluate(element => getComputedStyle(element).translate)).toBe('none');
    expect(await photo.evaluate(element => getComputedStyle(element).transform)).toBe('none');
    expect(await page.locator('#hero img').evaluate(element => getComputedStyle(element).animationName)).toBe('none');
    await expect(page.locator('.minimum-motion-toggle')).toBeHidden();
  } finally {
    if (server) await new Promise(resolve => {
      server.close(resolve);
      server.closeAllConnections();
    });
    await rm(temp, { recursive: true, force: true });
  }
});
