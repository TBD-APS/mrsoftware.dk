import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { createAzurePublicOrigin } from '../../tools/azure-public-origin.mjs';
import { packageAzurePublic } from '../../tools/package-azure-public.mjs';

for (const [locale, path, labels] of [
  ['en', '/', { products: 'Products', team: 'The team', contact: 'Contact', all: 'All products', nav: 'Main navigation', pause: 'Pause motion', features: 'What can it do?', hero: 'Get orders, stock and delivery under control' }],
  ['da', '/da/', { products: 'Produkter', team: 'Holdet', contact: 'Kontakt', all: 'Alle produkter', nav: 'Hovednavigation', pause: 'Sæt bevægelse på pause', features: 'Hvad kan det?', hero: 'Få styr på ordrer, lager og levering' }],
  ['sv', '/sv/', { products: 'Produkter', team: 'Teamet', contact: 'Kontakt', all: 'Alla produkter', nav: 'Huvudnavigering', pause: 'Pausa rörelse', features: 'Vad kan det göra?', hero: 'Programvara för order, lager och leverans' }],
  ['de', '/de/', { products: 'Produkte', team: 'Das Team', contact: 'Kontakt', all: 'Alle Produkte', nav: 'Hauptnavigation', pause: 'Bewegung pausieren', features: 'Was kann es?', hero: 'Software für Aufträge, Lager und Lieferung' }],
]) {
  test(`Azure homepage skeleton: ${locale} navigation, proof and bookmarks with only the consent and agent-tools scripts`, async ({ page, isMobile }) => {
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
      await expect(page.locator('#hero img')).toBeVisible();
      await expect(page.getByRole('heading', { name: labels.hero })).toBeVisible();
      await expect(page.locator('#hero .minimum-bullets li')).toHaveCount(3);
      // The text stands on a solid panel, so it is readable on any picture.
      await expect(page.locator('#hero .minimum-hero-copy')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
      const heroBox = await page.locator('#hero.minimum-hero-stage').boundingBox();
      const copyBox = await page.locator('#hero .minimum-hero-copy').boundingBox();
      const artBox = await page.locator('#hero img').boundingBox();
      const motionBox = await page.locator('.minimum-motion').boundingBox();
      const consentBox = await page.locator('.minimum-consent').boundingBox();
      expect(heroBox.height).toBeGreaterThanOrEqual(page.viewportSize().height - heroBox.y - 2);
      expect(heroBox.y + heroBox.height).toBeGreaterThanOrEqual(page.viewportSize().height - 2);
      expect(Math.abs(artBox.x)).toBeLessThan(2);
      expect(artBox.width).toBeGreaterThan(page.viewportSize().width - 20);
      expect(Math.abs(motionBox.x)).toBeLessThan(2);
      expect(motionBox.width).toBeGreaterThan(page.viewportSize().width - 20);
      expect(Math.abs(consentBox.x)).toBeLessThan(2);
      expect(consentBox.width).toBeGreaterThan(page.viewportSize().width - 20);
      expect(copyBox.x).toBeGreaterThanOrEqual(artBox.x);
      expect(copyBox.y).toBeGreaterThan(artBox.y);
      expect(copyBox.y + copyBox.height).toBeLessThanOrEqual(heroBox.y + heroBox.height + 1);
      expect(copyBox.x + copyBox.width).toBeLessThanOrEqual(artBox.x + artBox.width + 1);
      const nav = page.getByRole('navigation', { name: labels.nav });
      await expect(nav.getByRole('link')).toHaveText([labels.team, labels.contact]);
      await nav.locator('summary').click();
      await expect(nav.getByRole('link')).toHaveText(['Tradey', 'Producey', 'Shippy', 'Roady', labels.all, labels.team, labels.contact]);
      await nav.getByRole('link', { name: labels.all, exact: true }).click();
      expect(new URL(page.url()).hash).toBe('#products');
      await expect(page.locator('#products h2')).toBeInViewport();
      await nav.getByRole('link', { name: labels.team, exact: true }).click();
      expect(new URL(page.url()).hash).toBe('#holdet');
      await expect(page.locator('#holdet h2')).toBeInViewport();
      await nav.getByRole('link', { name: labels.contact, exact: true }).click();
      expect(new URL(page.url()).hash).toBe('#contact');
      await expect(page.locator('#contact h2')).toBeInViewport();
      await expect(page.locator('#undervejs')).toBeVisible();
      await expect(page.locator('#fremme')).toBeVisible();
      await expect(page.locator('#start')).toBeVisible();
      // Every picture in the page's content is a real one that loads.
      const pictures = page.locator('main img');
      await expect(pictures).toHaveCount(6);
      for (const picture of await pictures.all()) {
        // Two pictures drift slowly, so do not wait for them to stand still.
        await picture.evaluate(image => image.scrollIntoView());
        await expect.poll(() => picture.evaluate(image => image.complete && image.naturalWidth > 0)).toBe(true);
      }
      // The two journey pictures have the same shape. They stand side by side, or under each other on a phone.
      const [transit, received] = await page.locator('.minimum-journey-image').evaluateAll(images => images.map(image => {
        const { x, y, width, height } = image.getBoundingClientRect();
        return { x, y, width, height, file: image.currentSrc.split('/').pop() };
      }));
      expect([transit.file, received.file]).toEqual(isMobile ? ['transit-mobile.webp', 'received-mobile.webp'] : ['transit.webp', 'received.webp']);
      expect(Math.abs(transit.width - received.width)).toBeLessThan(1);
      expect(Math.abs(transit.height - received.height)).toBeLessThan(1);
      if (isMobile) expect(received.y).toBeGreaterThan(transit.y + transit.height);
      else expect(Math.abs(transit.y - received.y)).toBeLessThan(1);
      // The bullets in a product card stand under each other, so their text never overlaps.
      const size = page.viewportSize();
      for (const width of isMobile ? [size.width] : [768, 1024, size.width]) {
        await page.setViewportSize({ width, height: size.height });
        const crossed = await page.locator('.minimum-product-card').evaluateAll(cards => cards.filter(card => {
          const [first, second] = [...card.querySelectorAll('.minimum-bullets li')].map(item => item.getBoundingClientRect());
          return second.top < first.bottom || card.scrollWidth > card.clientWidth;
        }).map(card => card.id));
        expect(crossed, `cards with crossed text at ${width} pixels`).toEqual([]);
      }
      await expect(page.locator('.minimum-flow')).toBeVisible();
      if (!isMobile) {
        const card = page.locator('.minimum-products li').first();
        await card.hover();
        await expect.poll(() => card.evaluate(element => getComputedStyle(element).translate)).toBe('0px -2px');
      }
      await page.getByLabel(labels.pause).check();
      await expect(page.locator('.minimum-motion-toggle')).toBeChecked();
      await expect(page.locator('#hero img')).toHaveCSS('animation-play-state', 'paused');
      await expect(page.locator('#holdet')).toContainText('Rasmus');
      await expect(page.locator('#holdet')).toContainText('Mahad');
      await expect(page.locator('#holdet')).toContainText('William');
      for (const [fragment, section] of [['solutions', 'products'], ['produkter', 'products'], ['kontakt', 'contact']]) {
        await page.goto(origin + path + '#' + fragment);
        await expect(page.locator('#' + section + ' h2')).toBeInViewport();
      }
      await expect(page.locator('#proof')).toContainText('Workslip');
      const subject = locale === 'en' ? 'Roady%20demo' : locale === 'de' ? 'Roady-Demo' : 'Roady-demo';
      await expect(page.locator('#demo a.button')).toHaveAttribute('href', path + 'contact/?product=roady');
      await expect(page.locator('#demo [data-email] a')).toHaveAttribute('href', 'mailto:wp@mrsoftware.dk?subject=' + subject);
      await expect(page.locator('iframe, form')).toHaveCount(0);
      // The consent banner asks first; nothing loads from Meta or anywhere else before Allow.
      await expect(page.getByRole('region', { name: 'Cookies' })).toBeVisible();
      // Let every script finish loading first, so a script added later would show here and in the request list.
      await page.waitForLoadState('networkidle');
      expect(await page.locator('script[src]').evaluateAll(scripts => scripts.map(script => script.getAttribute('src'))))
        .toEqual(['/js/consent.js', '/js/agent-tools.js']);
      expect(external).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      expect(results.violations).toEqual([]);
      await page.goto(origin + path + 'products/tradey/');
      await expect(page.getByRole('heading', { name: locale === 'da' ? 'Det kan det ikke i dag' : 'What it does not do today' })).toHaveCount(0);
      await expect(page.getByRole('heading', { name: labels.features })).toBeVisible();
      await expect(page.locator('.minimum-product .minimum-hero .minimum-bullets li')).toHaveCount(3);
      await expect(page.locator('.minimum-product .minimum-hero-stage')).toHaveCount(0);
      await expect(page.locator('main.minimum-product')).toHaveAttribute('data-product', 'Tradey');
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await expect(page.locator('.minimum-product h2').first()).toHaveText(/ Tradey\?$/);
      await expect(page.locator('.minimum-flow')).toBeVisible();
      expect(await page.locator('script[src]').evaluateAll(scripts => scripts.map(script => script.getAttribute('src'))))
        .toEqual(['/js/consent.js']);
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
    await expect(page.locator('.minimum-languages summary .minimum-flag')).toHaveCount(1);
    await page.locator('.minimum-languages summary').click();
    await expect(page.locator('.minimum-languages a')).toHaveText(['English', 'Dansk', 'Svenska', 'Norsk bokmål', 'Deutsch', 'Suomi', 'Nederlands']);
    await expect(page.locator('.minimum-languages a .minimum-flag')).toHaveCount(7);
    await expect(page.locator('.minimum-languages a .minimum-flag').first()).toBeVisible();
    await page.locator('.minimum-languages a[lang="fi"]').click();
    await expect(page).toHaveURL(origin + '/fi/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'fi');
    await expect(page.locator('h1')).toBeVisible();
    await page.goto(origin + '/nl/privacy-policy/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'nl');
    await expect(page.getByRole('heading', { name: 'Privacybeleid' })).toBeVisible();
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
    const card = page.locator('.minimum-products li').first();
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
