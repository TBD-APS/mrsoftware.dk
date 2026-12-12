import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { startSite } from '../../tools/ux-site.mjs';
import { prepareContext } from './fixtures.mjs';
import { productContentJourneys } from './product-content-journeys.mjs';

const catalogue = JSON.parse(await readFile(new URL('../../data/links.json', import.meta.url), 'utf8'));
const priceAmount = /(?:DKK|EUR|USD|kr\.|€|\$)\s?\d|\d\s?(?:DKK|EUR|USD|kr\.|€)/;

async function productContentWithoutApprovedOffer(page, product) {
  const main = page.locator('main');
  if (product === 'shippy') {
    await main.locator('section#supply-chain-offer').evaluate(offer => offer.remove());
  }
  return main;
}

test('the price check covers every part of main outside the approved supply-chain offer', async ({ page }) => {
  await page.setContent(`
    <main>
      <section><p>Contact us to agree a price.</p></section>
      <section id="supply-chain-offer"><p>From DKK 18,000</p></section>
    </main>
  `);
  await expect(await productContentWithoutApprovedOffer(page, 'workslip')).toContainText(priceAmount);
  const main = await productContentWithoutApprovedOffer(page, 'shippy');
  await expect(main).not.toContainText(priceAmount);

  await page.locator('main').evaluate(element => element.insertAdjacentHTML('beforeend', '<aside>DKK 250</aside>'));
  await expect(main).toContainText(priceAmount);

  await page.locator('main > aside').evaluate(aside => aside.replaceWith('DKK 250'));
  await expect(main).toContainText(priceAmount);
});

for (const product of ['workslip', 'tradey', 'shippy', 'roady']) {
  for (const language of ['en', 'da']) {
    test(`${product} ${language}: use cases, feature boxes and agreed pricing`, async ({ page, context }, testInfo) => {
      const app = await startSite();
      try {
        await prepareContext(context, app.base);
        await page.emulateMedia({ reducedMotion: 'reduce' });
        const base = app.base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk');
        const address = `${base}${language === 'da' ? 'da/' : ''}products/${product}/`;
        await page.goto(address);
        await expect(page.locator('.product-signature')).toHaveText('Simply Powered by MR Software');
        for (const journey of productContentJourneys.filter(item => item.target.startsWith('#'))) {
          const link = page.locator(`.product-section-links a[href="${journey.target}"]`);
          await link.click();
          await expect(page).toHaveURL(address + journey.target);
          const section = page.locator(journey.target);
          await expect(section.locator('h2').first()).toBeInViewport();
          await page.reload();
          await expect(section.locator('h2').first()).toBeInViewport();

          const cards = section.locator('.product-card-grid > li');
          expect(await cards.count()).toBeGreaterThanOrEqual(3);
          const layout = await cards.evaluateAll(nodes => nodes.map(node => {
            const style = getComputedStyle(node);
            const box = node.getBoundingClientRect();
            return { x: box.x, y: box.y, width: box.width, border: parseFloat(style.borderTopWidth), padding: parseFloat(style.paddingLeft), cursor: style.cursor };
          }));
          for (const card of layout) {
            expect(card.border).toBeGreaterThanOrEqual(1);
            expect(card.padding).toBeGreaterThanOrEqual(16);
            expect(card.cursor).not.toBe('pointer');
          }
          if (testInfo.project.name === 'phone') {
            expect(layout[1].x).toBe(layout[0].x);
            expect(layout[1].y).toBeGreaterThan(layout[0].y);
          } else {
            expect(layout[1].y).toBe(layout[0].y);
            expect(layout[1].x).toBeGreaterThan(layout[0].x + layout[0].width);
          }
          if (journey.id === 'use-cases') {
            await expect(cards.locator('.product-card-status')).toHaveText(Array(3).fill(language === 'da' ? 'Eksempel' : 'Example'));
            await expect(section).toContainText(language === 'da' ? 'kund' : 'customer');
            if (product === 'tradey' || product === 'shippy') await expect(section).toContainText(language === 'da' ? 'ikke med i eksemplet' : 'not in the walkthrough');
          }
          await testInfo.attach(`${product}-${language}-${journey.id}-${testInfo.project.name}`, { body: await section.screenshot(), contentType: 'image/png' });
          await page.goBack();
          await expect(page).toHaveURL(address);
        }
        // Workslip, Tradey and Shippy keep their product-specific pricing entry
        // (/pricing/<product>/); Roady has none, so it uses the general page.
        const source = product === 'roady' ? 'roady-product' : product;
        const pricing = productContentJourneys.find(item => item.id === 'pricing').target;
        const priceLinks = catalogue.links[source].filter(link => catalogue.places.find(place => place.id === link.toId)?.href.startsWith(pricing));
        expect(priceLinks).toHaveLength(1);
        expect(priceLinks[0].label ?? catalogue.places.find(place => place.id === priceLinks[0].toId).title).toBe('To be agreed');
        const price = page.locator(`[data-related-from="${source}"] a`).filter({ hasText: language === 'da' ? 'Aftales' : 'To be agreed' });
        await expect(price).toHaveCount(1);
        expect(new URL(await price.getAttribute('href'), base).pathname.startsWith(pricing)).toBe(true);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
        for (const link of await page.locator('.product-section-links a').all()) {
          const box = await link.boundingBox();
          expect(box.width).toBeGreaterThanOrEqual(24);
          expect(box.height).toBeGreaterThanOrEqual(24);
        }
        // Finish the browser checks before removing the approved offer from this test page.
        const main = await productContentWithoutApprovedOffer(page, product);
        await expect(main).not.toContainText(priceAmount);
      } finally { await app.close(); }
    });
  }
}

test('product content and pricing remain available without JavaScript', async ({ browser, page }) => {
  const app = await startSite();
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: page.viewportSize() });
  try {
    await prepareContext(context, app.base);
    const view = await context.newPage();
    for (const language of ['en', 'da']) for (const product of ['workslip', 'tradey', 'shippy', 'roady']) {
      await view.goto(app.base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk') + `${language === 'da' ? 'da/' : ''}products/${product}/`);
      await expect(view.locator('#use-cases .product-card-grid > li')).toHaveCount(3);
      const price = view.locator('main a').filter({ hasText: language === 'da' ? 'Aftales' : 'To be agreed' });
      await expect(price).toHaveCount(1);
      expect(new URL(await price.getAttribute('href'), app.base).pathname.startsWith('/pricing/')).toBe(true);
    }
  } finally { await context.close(); await app.close(); }
});

for (const locale of [
  { prefix: '', language: 'en', entry: 'Supply chain pilot and prices', pilot: 'DKK 95,000 excl. VAT', saas: 'From DKK 18,000/month excl. VAT', azure: 'Price on request', cta: 'Get a quote' },
  { prefix: 'da/', language: 'da', entry: 'Pilot og priser for forsyningskæden', pilot: '95.000 kr. ekskl. moms', saas: 'Fra 18.000 kr./md. ekskl. moms', azure: 'Efter tilbud', cta: 'Få et tilbud' },
]) {
  test(`${locale.language}: find the supply chain pilot from Shippy or Roady and request a quote`, async ({ page, context }) => {
    const app = await startSite();
    try {
      await prepareContext(context, app.base);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      const base = app.base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk') + locale.prefix;
      const offerUrl = base + 'products/shippy/#supply-chain-offer';
      await page.goto(base);
      const story = page.locator('#supply-chain-story');
      await story.locator('button[data-story-step="order"]').click();
      await story.locator('#story-order').getByRole('link', { name: 'Shippy' }).click();
      await page.locator('.product-section-links').getByRole('link', { name: locale.entry, exact: true }).click();
      await expect(page).toHaveURL(offerUrl);

      await page.goto(base);
      await story.locator('button[data-story-step="transport"]').click();
      await story.locator('#story-transport').getByRole('link', { name: 'Roady' }).click();
      await page.locator('[data-related-from="roady-product"]').getByRole('link', { name: locale.entry }).click();
      await expect(page).toHaveURL(offerUrl);
      const offer = page.locator('#supply-chain-offer');
      await expect(offer.getByRole('heading', { level: 2 })).toBeInViewport();
      await expect(offer.locator('.supply-chain-price')).toHaveText([locale.pilot, locale.saas, locale.azure]);
      await expect(offer.locator('form')).toHaveCount(0);
      await expect(offer).not.toContainText('Workslip');
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);

      await offer.getByRole('link', { name: locale.cta, exact: true }).click();
      await expect(page).toHaveURL(base + 'contact/#book-demo-shippy');
      await expect(page.locator('#book-demo-form')).toBeVisible();
      await expect(page.locator('#book-product')).toHaveValue('shippy');
    } finally { await app.close(); }
  });
}

for (const language of ['en', 'da']) {
  test(`${language}: read each product workflow and reach the team without JavaScript`, async ({ browser, page }) => {
    const app = await startSite();
    const context = await browser.newContext({ javaScriptEnabled: false, viewport: page.viewportSize() });
    try {
      await prepareContext(context, app.base);
      const view = await context.newPage();
      const base = app.base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk');
      for (const product of ['workslip', 'tradey', 'shippy', 'roady', 'producey']) {
        const address = `${base}${language === 'da' ? 'da/' : ''}products/${product}/`;
        await view.goto(address);
        const hero = view.locator('.product-hero');
        const workflow = hero.getByRole('figure', { name: new RegExp(product, 'i') });
        const steps = workflow.getByRole('list').getByRole('listitem');
        expect(await steps.count()).toBeGreaterThanOrEqual(4);
        for (const step of await steps.all()) {
          await step.scrollIntoViewIfNeeded();
          await expect(step).toBeInViewport();
          await expect(step).not.toHaveText('');
        }
        // The illustration must not present sample or planned steps as working controls.
        await expect(workflow.locator('a, button, input, [role="button"]')).toHaveCount(0);
        const caption = workflow.locator('figcaption');
        if (product === 'producey') {
          await expect(caption).toContainText(language === 'da' ? 'Planlagt' : 'Planned');
        } else {
          const timeline = language === 'da' ? '.*tidslinje.*' : '.+timeline';
          await expect(caption).toHaveText(new RegExp('^' + product + ' · ' + timeline + '$', 'i'));
          await expect(caption.locator('.demo-tag')).toHaveCount(0);
          await expect(caption).not.toContainText(/demo[ ]*data|synthetic|syntetisk/i);
        }
        expect(await view.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);

        const contact = hero.locator(`a[href^="${language === 'da' ? '/da' : ''}/contact/"]`).first();
        const destination = new URL(await contact.getAttribute('href'), base).href;
        await contact.click();
        await expect(view).toHaveURL(destination);
        await expect(view.locator('#book-demo-form')).toBeVisible();
        await view.goBack();
        await expect(view).toHaveURL(address);
      }
    } finally { await context.close(); await app.close(); }
  });
}
