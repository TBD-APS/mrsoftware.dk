import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { startSite } from '../../tools/ux-site.mjs';
import { prepareContext } from './fixtures.mjs';
import { homepageJourneys } from './homepage-journeys.mjs';

const publicBase = base => base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk');

test('product links are available without JavaScript and research is absent from the homepage', async ({ browser, page }) => {
  const app = await startSite();
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: page.viewportSize() });
  try {
    await prepareContext(context, app.base);
    const noScriptPage = await context.newPage();
    await noScriptPage.goto(publicBase(app.base));
    const links = noScriptPage.locator('.commercial-entrypoints');
    await expect(links.getByRole('heading', { name: 'Try the software' })).toBeVisible();
    await expect(noScriptPage.locator('.hero-demo-link').getByRole('link')).toHaveAttribute('href', '/demo/#mini-demo');
    await expect(noScriptPage.locator('#research, a[href="/research/"]')).toHaveCount(0);
    await noScriptPage.locator('#solutions').getByRole('link', { name: 'Tradey', exact: true }).click();
    await expect(noScriptPage).toHaveURL(/\/products\/tradey\/$/);
    await expect(noScriptPage.locator('.commercial-entrypoints .related-link').first()).toBeVisible();
  } finally { await context.close(); await app.close(); }
});

for (const locale of ['', 'da/']) {
  test(`late fonts keep the hero heading and actions in place: ${locale || '/'}`, async ({ page, context }) => {
    const app = await startSite();
    let releaseFonts;
    const fonts = new Promise(resolve => { releaseFonts = resolve; });
    try {
      await prepareContext(context, app.base);
      await context.route('**/assets/fonts/*.woff2', async route => { await fonts; await route.fallback(); });
      await page.goto(publicBase(app.base) + locale, { waitUntil: 'domcontentloaded' });
      const positions = () => page.evaluate(() => ['#hero-heading', '.hero-row'].map(selector => {
        const box = document.querySelector(selector).getBoundingClientRect();
        return { top: box.top, height: box.height };
      }));
      const before = await positions();
      releaseFonts();
      await page.evaluate(async () => { await document.fonts.ready; });
      const after = await positions();
      for (let index = 0; index < before.length; index++) {
        expect(Math.abs(after[index].top - before[index].top), `element ${index} stays in place after fonts load`).toBeLessThanOrEqual(1);
        expect(Math.abs(after[index].height - before[index].height), `element ${index} keeps its height after fonts load`).toBeLessThanOrEqual(1);
      }
    } finally { releaseFonts(); await app.close(); }
  });
}

for (const journey of homepageJourneys) {
  test(`${journey.task} (${journey.id})`, async ({ page, context }, testInfo) => {
    const app = await startSite();
    try {
      await prepareContext(context, app.base);
      await page.goto(publicBase(app.base));

      let clicks = 0;
      let menuTaps = 0;
      if (journey.target) {
        const link = page.locator(`a[href="${journey.target}"]`).filter({ visible: true }).first();
        // On a phone the section links live in the menu, which costs one extra tap.
        if (!await link.count()) {
          await page.locator('.nav-toggle').click();
          menuTaps += 1;
        }
        await link.click({ timeout: 5_000 });
        clicks += 1;
        await expect(page).toHaveURL(new RegExp(`${journey.target}$`));
      }

      const section = journey.target ? page.locator(journey.target) : page.locator('#main');
      await expect(section.getByRole('heading', { name: journey.expectedHeading }).first()).toBeVisible();
      expect(clicks).toBeLessThanOrEqual(journey.budget);
      expect(menuTaps).toBeLessThanOrEqual(1);
      await page.waitForLoadState('networkidle');

      const widths = await page.locator('html').evaluate(node => ({
        scroll: node.scrollWidth,
        client: node.clientWidth,
      }));
      expect(widths.scroll - widths.client).toBeLessThanOrEqual(1);

      await testInfo.attach(`${journey.id}-${testInfo.project.name}`, {
        body: await page.screenshot(),
        contentType: 'image/png',
      });
    } finally {
      await app.close();
    }
  });
}

test('Product links and factual result labels stay explicit', async ({ page, context }) => {
  const app = await startSite();
  try {
    await prepareContext(context, app.base);
    await page.goto(publicBase(app.base));

    // The homepage cards open the product pages; each product page carries the link to the product itself.
    const solutions = page.locator('#solutions');
    await expect(solutions.getByRole('link', { name: 'Tradey', exact: true })).toHaveAttribute('href', '/products/tradey/');
    await expect(solutions.getByRole('link', { name: 'Shippy', exact: true })).toHaveAttribute('href', '/products/shippy/');
    await expect(solutions.getByRole('link', { name: 'Roady', exact: true })).toHaveAttribute('href', '/demo/roady/');
    // The homepage presents the four selected use cases.
    await expect(solutions.locator('.cards > article h3')).toHaveText(['Tradey', 'Shippy', 'Roady', 'Producey']);
    await expect(solutions.getByRole('link', { name: 'Integrations', exact: true })).toHaveCount(0);
    await expect(page.locator('#results')).toContainText('Workslip · Customer story');
    await expect(page.locator('#results')).toContainText('Technicians record the work, hours and checks once on site.');
    await expect(page.locator('#results figcaption')).toContainText('with a fictional job');
    // KR-03: the former medians lack a measurement source; do not republish or extrapolate them.
    await expect(page.locator('main')).not.toContainText(/3 min|4[.,]6 days|2 h 30 min|15 min|Potential per/);
    await expect(page.locator('#results .metric-value, #results .potential')).toHaveCount(0);
    // Keep non-production availability and record provenance clear without badges.
    await expect(page.locator('#solutions article').filter({ hasText: 'Tradey' }).locator('.status-state')).toHaveText('In development · Available to try');
    await expect(page.locator('#solutions article').filter({ hasText: 'Shippy' }).locator('.status-state')).toHaveText('Preview');
    await expect(page.locator('#solutions article').filter({ hasText: 'Roady' }).locator('.status-state')).toHaveText('Preview');
    for (const figure of await page.locator('#main figure.frame').all()) {
      await expect(figure).toHaveAttribute('aria-label', /example records/i);
      const tags = figure.locator('.demo-tag');
      await expect(tags).toHaveCount(0);

    }
    await expect(solutions).toContainText('The illustrations use example records, not customer data.');
    // Internal process notes and prices stay out of the public page.
    await expect(page.locator('body')).not.toContainText(/internal approval|TODO|kr\.|DKK|€/i);
    await expect(page.locator('body')).not.toContainText('—');

    await page.goto(publicBase(app.base) + 'products/workslip/');
    await expect(page.getByRole('link', { name: /Open Workslip/ })).toHaveAttribute('href', 'https://app.mrsoftware.dk/');
    await expect(page.locator('.product-hero .status-state')).toHaveText('Live');
    await page.goto(publicBase(app.base) + 'products/tradey/');
    await expect(page.getByRole('link', { name: /Open the Tradey walkthrough/ })).toHaveAttribute('href', '/demos/tradey/');
    await expect(page.locator('.product-hero .status-state')).toHaveText('In development · Available to try');
    await page.goto(publicBase(app.base) + 'products/shippy/');
    await expect(page.locator('.product-hero .status-state')).toHaveText('Preview');
    // The category overview still uses generic system types and explains availability.
    await page.goto(publicBase(app.base) + 'integrations/');
    const categories = page.locator('#categories');
    await expect(categories.getByRole('heading', { level: 3 })).toHaveText([
      'ERP and order management', 'Accounting and invoicing', 'Carriers and shipping lines',
      'Freight forwarders', 'Customs and trade documents', 'Warehouse and inventory',
      'Email and messaging', 'Files and spreadsheets',
    ]);
    await expect(categories).toContainText('Availability depends on the product');
  } finally {
    await app.close();
  }
});

test('Public pages omit retired products and their old routes return 404', async ({ page, context }) => {
  const app = await startSite();
  try {
    await prepareContext(context, app.base);
    const base = publicBase(app.base);
    for (const locale of ['', 'da/']) {
      for (const route of ['', 'demo/', 'integrations/', 'roadmap/', 'roadmap/report/']) {
        expect((await page.goto(base + locale + route)).status()).toBe(200);
        await expect(page.locator('a[href*="guessy" i], a[href*="greeny" i]')).toHaveCount(0);
        await expect(page.locator('body')).not.toContainText(/\b(?:Guessy|Greeny)\b/i);
      }
      for (const route of ['demo/greeny/', 'products/greeny/']) {
        expect((await page.goto(base + locale + route)).status()).toBe(404);
      }
    }
  } finally {
    await app.close();
  }
});

test('Homepage uses the approved visual tokens and responsive layout', async ({ page, context }) => {
  const app = await startSite();
  try {
    await prepareContext(context, app.base);
    await page.goto(publicBase(app.base));

    await page.evaluate(() => document.fonts.ready);
    const tokens = await page.locator('body').evaluate(() => {
      const root = getComputedStyle(document.documentElement);
      return {
        ink: root.getPropertyValue('--ink').trim(),
        paper: root.getPropertyValue('--paper').trim(),
        accent: root.getPropertyValue('--accent').trim(),
        radius: root.getPropertyValue('--radius').trim(),
        heroBackground: getComputedStyle(document.querySelector('.hero')).backgroundColor,
        footerBackground: getComputedStyle(document.querySelector('.site-footer')).backgroundColor,
        bodyBackground: getComputedStyle(document.body).backgroundColor,
        headerBackground: getComputedStyle(document.querySelector('.site-header')).backgroundColor,
        sectionBackgrounds: [...document.querySelectorAll('main > section')].map(section => ({
          id: section.id || section.className,
          background: getComputedStyle(section).backgroundColor,
        })),
        themeColor: document.querySelector('meta[name="theme-color"]').content,
        primaryBackground: getComputedStyle(document.querySelector('.button-primary')).backgroundColor,
        heroPrimaryBackground: getComputedStyle(document.querySelector('.hero .button-primary')).backgroundColor,
        integrationsBackground: getComputedStyle(document.querySelector('#integrations')).backgroundColor,
        fontLoaded: document.fonts.check('600 42px "Space Grotesk"'),
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });

    expect(tokens.ink).toBe('#211d1e');
    expect(tokens.paper).toBe('#fcfbfa');
    expect(tokens.accent).toBe('#8a1c2c');
    expect(tokens.radius).toBe('8px');
    expect(tokens.bodyBackground).toBe('rgb(255, 255, 255)');
    expect(tokens.headerBackground).toBe(tokens.bodyBackground);
    expect(tokens.heroBackground).toBe(tokens.bodyBackground);
    expect(tokens.footerBackground).toBe(tokens.bodyBackground);
    expect(tokens.integrationsBackground).toBe(tokens.bodyBackground);
    expect(tokens.themeColor).toBe('#ffffff');
    for (const section of tokens.sectionBackgrounds) {
      expect(section.background, `${section.id} has a white surface`).toBe('rgb(255, 255, 255)');
    }
    // Shared whitelabel buttons rest in ink and slide to the colour of what they do on hover.
    expect(tokens.primaryBackground).toBe('rgb(33, 29, 30)');
    expect(tokens.heroPrimaryBackground).toBe(tokens.primaryBackground);
    expect(tokens.fontLoaded).toBe(true);
    expect(tokens.overflow).toBeLessThanOrEqual(1);
  } finally {
    await app.close();
  }
});

test('Homepage keeps white surfaces in English and Danish', async ({ page, context }) => {
  const app = await startSite();
  try {
    await prepareContext(context, app.base);
    for (const locale of ['', 'da/']) {
      await page.goto(publicBase(app.base) + locale);
      const result = await page.evaluate(() => ({
        sections: [...document.querySelectorAll('main > section')].every(
          section => getComputedStyle(section).backgroundColor === 'rgb(255, 255, 255)',
        ),
        theme: document.querySelector('meta[name="theme-color"]').content,
        storyText: getComputedStyle(document.querySelector('.story-panel-copy h3')).color,
        storyPaper: getComputedStyle(document.querySelector('.story-paper')).fill,
        useCaseSurfaces: [...document.querySelectorAll('.use-case-example, .use-case-flow')].every(
          surface => getComputedStyle(surface).backgroundColor === 'rgb(255, 255, 255)',
        ),
      }));
      expect(result.sections).toBe(true);
      expect(result.theme).toBe('#ffffff');
      expect(result.storyText).toBe('rgb(33, 29, 30)');
      expect(result.storyPaper).toBe('rgb(255, 255, 255)');
      expect(result.useCaseSurfaces).toBe(true);
    }
  } finally {
    await app.close();
  }
});

test('Buttons rest in ink, slide to what they do on hover and say where they go, in English and Danish', async ({ page, context }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'pointer hover');
  const app = await startSite();
  try {
    await prepareContext(context, app.base);
    await page.goto(publicBase(app.base));
    const walkthrough = page.locator('.hero').getByRole('link', { name: 'Request a walkthrough' });
    await expect(walkthrough).toHaveCSS('background-color', 'rgb(33, 29, 30)');
    await expect(walkthrough).toHaveCSS('color', 'rgb(252, 251, 250)');
    await walkthrough.hover();
    await expect(walkthrough).toHaveCSS('border-top-color', 'rgb(37, 99, 235)');
    const line = page.locator('.mr-hint');
    await expect(line).toBeVisible();
    await expect(line).toContainText('Navigation');
    await expect(line).toContainText('Goes to Contact');

    await page.goto(publicBase(app.base) + 'da/');
    const danish = page.locator('.hero .button-primary').first();
    await expect(danish).toHaveCSS('background-color', 'rgb(33, 29, 30)');
    await danish.hover();
    await expect(danish).toHaveCSS('border-top-color', 'rgb(37, 99, 235)');
    const danishLine = page.locator('.mr-hint');
    await expect(danishLine).toBeVisible();
    await expect(danishLine).toContainText('Navigation');
    await expect(danishLine).toContainText('Går til Kontakt');
  } finally {
    await app.close();
  }
});

test('Mobile navigation opens, closes, and returns focus', async ({ page, context }, testInfo) => {
  test.skip(testInfo.project.name !== 'phone', 'phone behavior');
  const app = await startSite();
  try {
    await prepareContext(context, app.base);
    await page.goto(publicBase(app.base));

    const toggle = page.locator('.nav-toggle');
    await expect(toggle).toHaveAccessibleName('Open menu');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(toggle).toHaveAccessibleName('Close menu');
    await page.keyboard.press('Escape');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(toggle).toHaveAccessibleName('Open menu');
    await expect(toggle).toBeFocused();

    await toggle.click();
    await page.getByRole('link', { name: 'Use cases', exact: true }).click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(page).toHaveURL(/#solutions$/);
  } finally {
    await app.close();
  }
});

test('The Danish homepage heading stays inside its column on phones and beside the map', async ({ page, context }, testInfo) => {
  const app = await startSite();
  try {
    await prepareContext(context, app.base);
    const phone = testInfo.project.name === 'phone';
    await page.setViewportSize({ width: phone ? 320 : 1024, height: phone ? 844 : 900 });
    await page.goto(publicBase(app.base) + 'da/');
    await page.evaluate(() => document.fonts.ready);
    for (const width of phone ? [320, 375, 390] : [1024, 861, 1440]) {
      await page.setViewportSize({ width, height: phone ? 844 : 900 });
      const heading = await page.locator('#hero-heading').evaluate(node => {
        const word = node.querySelector('em');
        const title = node.getBoundingClientRect();
        const map = node.closest('.hero-grid').querySelector('.hero-media').getBoundingClientRect();
        return {
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          overhang: word.getBoundingClientRect().right - title.right,
          gapRight: map.left - title.right, gapBelow: map.top - title.bottom,
          mapWidth: map.width,
          lines: word.getClientRects().length,
        };
      });
      expect(heading.overflow, `${width}px has no horizontal scroll`).toBe(0);
      expect(heading.overhang, `${width}px keeps the gutter clear`).toBeLessThanOrEqual(1);
      expect(heading.lines, `${width}px keeps the last word intact`).toBe(1);
      expect(heading.mapWidth).toBeGreaterThan(0);
      expect(phone ? heading.gapBelow : heading.gapRight, `${width}px leaves space before the map`).toBeGreaterThan(0);
    }
  } finally { await app.close(); }
});

test('Homepage stays usable across the required viewport matrix', async ({ page, context }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'matrix runs once');
  const app = await startSite();
  try {
    await prepareContext(context, app.base);
    for (const width of [320, 375, 390, 768, 861, 900, 1024, 1440]) {
      await page.setViewportSize({ width, height: width <= 390 ? 844 : 900 });
      await page.goto(publicBase(app.base));
      const layout = await page.evaluate(() => {
        const h1 = document.querySelector('h1').getBoundingClientRect();
        const primary = document.querySelector('.hero .hero-actions a').getBoundingClientRect();
        return {
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          h1Width: h1.width,
          primaryHeight: primary.height,
        };
      });
      expect(layout.overflow, `${width}px has no horizontal overflow`).toBeLessThanOrEqual(1);
      expect(layout.h1Width, `${width}px shows the page title`).toBeGreaterThan(0);
      expect(layout.primaryHeight, `${width}px keeps the primary target usable`).toBeGreaterThanOrEqual(44);
    }
  } finally {
    await app.close();
  }
});

test('Contact shows company details without an external map', async ({ page, context }, testInfo) => {
  const app = await startSite();
  try {
    await prepareContext(context, app.base);
    await page.goto(publicBase(app.base) + 'contact/');
    const contact = page.locator('#main');
    await expect(contact.locator('iframe')).toHaveCount(0);
    const details = contact.locator('#details');
    await expect(details.getByRole('link', { name: 'wp@mrsoftware.dk', exact: true })).toHaveAttribute('href', 'mailto:wp@mrsoftware.dk');
    await expect(details.getByText('DK46743091', { exact: true })).toBeVisible();
    await expect(contact.locator('#customer-support').getByRole('link', { name: 'wp@mrsoftware.dk', exact: true })).toHaveAttribute('href', 'mailto:wp@mrsoftware.dk?subject=MR%20Software%20support');
    await testInfo.attach('contact-' + testInfo.project.name, { body: await contact.screenshot(), contentType: 'image/png' });
  } finally {
    await app.close();
  }
});

test('Images load and reduced motion disables smooth scrolling', async ({ page, context }) => {
  const app = await startSite();
  try {
    await prepareContext(context, app.base);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(publicBase(app.base));

    const images = page.locator('#main img');
    for (let index = 0; index < await images.count(); index += 1) {
      const image = images.nth(index);
      await image.scrollIntoViewIfNeeded();
      await expect.poll(() => image.evaluate(node => node.complete && node.naturalWidth > 0)).toBe(true);
    }

    const scrollBehavior = await page.locator('html').evaluate(node => getComputedStyle(node).scrollBehavior);
    expect(scrollBehavior).toBe('auto');
  } finally {
    await app.close();
  }
});

test('Keyboard navigation exposes the skip link first', async ({ page, context }) => {
  const app = await startSite();
  try {
    await prepareContext(context, app.base);
    await page.goto(publicBase(app.base));
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
    await expect(page.getByRole('link', { name: 'Skip to content' })).toBeVisible();
  } finally {
    await app.close();
  }
});

test('Header and footer carry the one-piece MR Software logo', async ({ page, context }) => {
  const app = await startSite();
  try {
    await prepareContext(context, app.base);
    await page.goto(publicBase(app.base));
    await expect(page.locator('.brand a')).toHaveAttribute('aria-label', 'MR Software home');
    const logos = page.locator('.brand-logo');
    await expect(logos).toHaveCount(2);
    await page.locator('.footer-logo').scrollIntoViewIfNeeded();
    for (const logo of await logos.all()) {
      await expect.poll(() => logo.evaluate(image => image.complete && image.naturalWidth > 0)).toBe(true);
      await expect(logo).toHaveAttribute('src', '/assets/images/brand/mr-mark.svg');
    }
    await expect(page.locator('.footer-legal').getByRole('link', { name: 'Privacy policy' })).toHaveAttribute('href', '/privacy-policy/');
  } finally {
    await app.close();
  }
});

test('The hero keeps its message and actions visible without waiting for media or motion', async ({ page, context }) => {
  const app = await startSite();
  try {
    await prepareContext(context, app.base);
    await context.route('**/assets/hero/**', route => route.abort());
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(publicBase(app.base));
    await expect(page.locator('#hero-heading')).toHaveAccessibleName('Save time across your supply chain.');
    const paths = page.getByRole('navigation', { name: 'Customer stories' }).getByRole('link');
    await expect(paths).toHaveCount(2);
    for (const link of await paths.all()) await expect(link).toBeInViewport({ ratio: 1 });
    const request = page.locator('.workflow-hero .hero-actions').getByRole('link', { name: 'Request a walkthrough' });
    await expect(request).toBeInViewport({ ratio: 1 });
    await request.click();
    await expect(page).toHaveURL(/\/contact\/#book-demo$/);
  } finally { await app.close(); }
});

test('Workslip opens with its step-by-step: six steps on site, the office review, then documentation (SAS-588)', async ({ page, context }) => {
  const app = await startSite();
  try {
    await prepareContext(context, app.base);
    await page.goto(publicBase(app.base) + 'products/workslip/');
    // The first section after the hero is the step-by-step.
    await expect(page.locator('main > section').nth(1).locator('.flowmap')).toHaveCount(1);
    const flow = page.locator('.flowmap');
    await expect(flow.locator('.flow-group h3')).toHaveText(['The job is recorded in six steps', 'The office reviews the same record', 'Documentation and overview']);
    // The Danish names are Workslip's own: JOB_STEPS and JOB_STATUS_LABELS in the Workslip front end.
    await expect(flow.locator('.is-field small')).toHaveText(['Sagsdetaljer', 'Anlægstyper', 'Kontrolpunkter', 'Timesedler', 'Afslutning', 'Attestering']);
    await expect(flow.locator('.is-office small')).toHaveText(['Til gennemsyn', 'Godkendt', 'Afvist', 'Genåbnet']);
    // Boxes are filled, not outlined.
    for (const box of await flow.locator('.flow-boxes li').all()) await expect(box).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  } finally {
    await app.close();
  }
});

test('The homepage hero starts with only its responsive poster in each language', async ({ page, context }, testInfo) => {
  const app = await startSite();
  const filmEntry = /\/assets\/hero\/editorial\/home-map\.[a-f0-9]{12}\.mp4$/;
  try {
    await prepareContext(context, app.base);
    for (const locale of ['', 'da/']) {
      await page.goto(publicBase(app.base) + locale);
      await expect(page.locator('.hero .hero-media picture')).toHaveCount(1);
      await expect(page.locator('.hero .hero-media img')).toBeVisible();
      await expect(page.locator('#hero-heading')).toBeVisible();
      if (testInfo.project.name === 'phone') {
        await expect(page.locator('.hero video')).toBeHidden();
        await expect(page.locator('.hero video')).not.toHaveAttribute('src', /./);
        continue;
      }
      // Wide screens fetch the map loop only after the page has loaded, so the
      // poster stays the first paint (tests/ux/hero-loop.pw.mjs covers playback).
      await expect.poll(() => page.evaluate(pattern => performance.getEntriesByType('resource')
        .some(entry => new RegExp(pattern).test(new URL(entry.name).pathname)), filmEntry.source)).toBe(true);
      const { load, film } = await page.evaluate(pattern => ({
        load: performance.getEntriesByType('navigation')[0].loadEventStart,
        film: Math.min(...performance.getEntriesByType('resource')
          .filter(entry => new RegExp(pattern).test(new URL(entry.name).pathname)).map(entry => entry.startTime)),
      }), filmEntry.source);
      expect(film).toBeGreaterThanOrEqual(load);
    }
  } finally {
    await app.close();
  }
});

for (const locale of ['/', '/da/']) test(`Homepage heading glyphs load without the large full fonts: ${locale}`, async ({ page, context }) => {
  const app = await startSite();
  try {
    await prepareContext(context, app.base);
    const fonts = [];
    page.on('request', request => { if (new URL(request.url()).pathname.startsWith('/assets/fonts/')) fonts.push(new URL(request.url()).pathname); });
    await page.goto(publicBase(app.base) + locale.slice(1));
    await page.evaluate(async () => { await document.fonts.ready; });
    expect(fonts.filter(path => path === "/assets/fonts/space-grotesk.woff2")).toHaveLength(1);
    expect(fonts).not.toContain('/assets/fonts/newsreader.woff2');
    expect(fonts).not.toContain('/assets/fonts/newsreader-italic.woff2');
  } finally { await app.close(); }
});

test('Pointing at a system type in the ticker pauses it and explains what it covers', async ({ page, context }, testInfo) => {
  test.skip(testInfo.project.name === 'phone', 'Hover is a pointer interaction; keyboard focus is checked on desktop too.');
  const app = await startSite();
  try {
    await prepareContext(context, app.base);
    await page.goto(publicBase(app.base));
    const ticker = page.locator('.ticker-wrap');
    const detail = ticker.locator('.ticker-detail');
    await expect(detail).toBeHidden();
    await ticker.locator('.ticker a').nth(2).hover({ force: true });
    await expect(ticker.locator('.ticker ul')).toHaveCSS('animation-play-state', 'paused');
    await expect(ticker.locator('.ticker a.is-active')).toHaveText('Carriers and shipping lines');
    await expect(detail).toBeVisible();
    await expect(detail).toContainText('Bookings, schedules and tracking.');
    // The panel can be reached with the pointer and leads on to the integrations overview.
    await expect(detail.getByRole('link', { name: /Explore integrations/ })).toBeInViewport();
    await detail.getByRole('link', { name: /Explore integrations/ }).hover();
    await expect(detail).toBeVisible();
    await expect(detail.getByRole('link', { name: /Explore integrations/ })).toHaveAttribute('href', '/integrations/#categories');

    // The keyboard gets the same explanation, and Escape closes it. The repeated copy is not focusable.
    await page.mouse.move(0, 0);
    await expect(detail).toBeHidden();
    await ticker.locator('.ticker a').first().focus();
    await expect(detail).toContainText('Orders, customers and items.');
    await page.keyboard.press('Escape');
    await expect(detail).toBeHidden();
    await expect(ticker.locator('li[aria-hidden="true"] a:not([tabindex="-1"])')).toHaveCount(0);
  } finally {
    await app.close();
  }
});

test('Top menu items turn bold and open their pages on hover or focus (SAS-586)', async ({ page, context }, testInfo) => {
  const app = await startSite();
  try {
    await prepareContext(context, app.base);
    if (testInfo.project.name === 'phone') {
      // The phone menu stays a flat list: the dropdowns are not shown and cannot be tabbed into.
      await page.goto(publicBase(app.base) + 'stories/');
      await page.getByRole('button', { name: 'Open menu' }).click();
      await expect(page.locator('.nav-sub').first()).toBeHidden();
      return;
    }
    for (const pathname of ['', 'stories/']) {
      await page.goto(publicBase(app.base) + pathname);
      const nav = page.locator('#main-nav');
      const products = nav.locator('.nav-group').filter({ has: page.getByRole('link', { name: 'Use cases', exact: true }) });
      const next = nav.getByRole('link', { name: 'Roadmap', exact: true });
      const before = (await next.boundingBox()).x;
      await products.getByRole('link', { name: 'Use cases', exact: true }).hover();
      await expect(products.getByRole('link', { name: 'Use cases', exact: true })).toHaveCSS('font-weight', '600');
      // Bold text does not push the next item sideways.
      expect(Math.abs((await next.boundingBox()).x - before)).toBeLessThanOrEqual(1);
      const sub = products.locator('.nav-sub');
      await expect(sub).toBeVisible();
      await expect(sub.getByRole('link')).toHaveText(['Tradey', 'Shippy', 'Roady', 'Producey']);
      await expect(sub.getByRole('link', { name: 'Roady' })).toHaveAttribute('href', '/products/roady/');
      await page.mouse.move(700, 600);
      await expect(sub).toBeHidden();
    }
    // Keyboard: focus opens the list, Tab walks into it, Escape closes it and returns to the item.
    await page.goto(publicBase(app.base) + 'stories/');
    const stories = page.locator('#main-nav .nav-group').filter({ has: page.getByRole('link', { name: 'Stories', exact: true }) });
    await stories.getByRole('link', { name: 'Stories', exact: true }).focus();
    await expect(stories.locator('.nav-sub')).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(stories.getByRole('link', { name: 'The offer' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(stories.getByRole('link', { name: 'Stories', exact: true })).toBeFocused();
    await expect(stories.locator('.nav-sub')).toBeHidden();
    // Items without pages under them, like Contact, get no list.
    await expect(page.locator('#main-nav .nav-group').filter({ has: page.getByRole('link', { name: 'Contact', exact: true }) })).toHaveCount(0);
  } finally {
    await app.close();
  }
});

test('The ticker keeps the focused explanation when the pointer leaves or visits another type', async ({ page, context }, testInfo) => {
  test.skip(testInfo.project.name === 'phone', 'Combined pointer and keyboard behavior.');
  const app = await startSite();
  try {
    await prepareContext(context, app.base);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(publicBase(app.base));
    const ticker = page.locator('.ticker-wrap');
    const first = ticker.locator('a[data-detail]').first();
    const second = ticker.locator('a[data-detail]').nth(1);
    const detail = ticker.locator('.ticker-detail');
    await first.hover();
    await first.focus();
    await page.mouse.move(0, 0);
    await expect(first).toBeFocused();
    await expect(detail).toBeVisible();
    await expect(detail).toContainText('Orders, customers and items.');

    await second.hover();
    await expect(detail).toContainText('Invoices, payments and accounts.');
    await page.mouse.move(0, 0);
    await expect(first).toBeFocused();
    await expect(detail).toBeVisible();
    await expect(detail).toContainText('Orders, customers and items.');
  } finally {
    await app.close();
  }
});

test('The ticker keeps the hovered explanation when keyboard focus moves outside', async ({ page, context }, testInfo) => {
  test.skip(testInfo.project.name === 'phone', 'Combined pointer and keyboard behavior.');
  const app = await startSite();
  try {
    await prepareContext(context, app.base);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(publicBase(app.base));
    const ticker = page.locator('.ticker-wrap');
    const first = ticker.locator('a[data-detail]').first();
    const second = ticker.locator('a[data-detail]').nth(1);
    const detail = ticker.locator('.ticker-detail');
    // Keep the next keyboard target on screen so moving focus does not scroll the pointer away.
    await ticker.evaluate(node => window.scrollBy(0, node.getBoundingClientRect().top - 160));
    const next = page.locator('.language-switch');
    await expect(next).toBeInViewport();
    await first.hover();
    await second.focus();
    await expect(detail).toContainText('Invoices, payments and accounts.');
    await next.focus();
    await expect(next).toBeFocused();
    await expect(detail).toBeVisible();
    await expect(detail).toContainText('Orders, customers and items.');
    await page.mouse.move(0, 0);
    await expect(detail).toBeHidden();
  } finally {
    await app.close();
  }
});

test('Escape dismisses ticker content and returns focus from Explore integrations', async ({ page, context }, testInfo) => {
  test.skip(testInfo.project.name === 'phone', 'Combined pointer and keyboard behavior.');
  const app = await startSite();
  try {
    await prepareContext(context, app.base);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(publicBase(app.base));
    const ticker = page.locator('.ticker-wrap');
    const first = ticker.locator('a[data-detail]').first();
    const detail = ticker.locator('.ticker-detail');
    await first.hover();
    await first.focus();
    await detail.getByRole('link', { name: /Explore integrations/ }).focus();
    await page.keyboard.press('Escape');
    await expect(detail).toBeHidden();
    await expect(first).toBeFocused();
    await page.mouse.move(0, 0);
    await expect(detail).toBeHidden();

    await page.locator('.language-switch').focus();
    await first.focus();
    await expect(detail).toBeVisible();
  } finally {
    await app.close();
  }
});

test('Visitors can meet the team from a product page in either language', async ({ browser, page }) => {
  const app = await startSite();
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: page.viewportSize() });
  try {
    await prepareContext(context, app.base);
    const visitor = await context.newPage();
    for (const [language, label, action] of [
      ['', 'About MR Software', 'Talk to the team'],
      ['/da', 'Om MR Software', 'Tal med holdet'],
    ]) {
      const base = publicBase(app.base);
      await visitor.goto(new URL(language + '/products/workslip/', base).href);
      await visitor.getByRole('link', { name: label, exact: true }).click({ timeout: 8_000 });
      await expect(visitor).toHaveURL(new URL(language + '/#who', base).href);
      const team = visitor.locator('#who');
      await expect(team.getByRole('heading', { level: 3 })).toHaveText(['Rasmus', 'Mahad', 'William']);
      await expect(team.locator('[data-cms-field=team-mahad-role]')).toHaveText(language ? 'Medstifter · Systemarkitektur' : 'Co-founder · Systems architecture');
      await expect(team.locator('[data-cms-field=team-william-role]')).toHaveText(language ? 'Design og indhold' : 'Design and content');
      expect(await visitor.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
      await team.getByRole('link', { name: action, exact: true }).click({ timeout: 8_000 });
      await expect(visitor).toHaveURL(new URL(language + '/contact/', base).href);
    }
  } finally { await context.close(); await app.close(); }
});
