import { test, expect } from '@playwright/test';
import { startSite } from '../../tools/ux-site.mjs';
import { prepareContext } from './fixtures.mjs';

const locales = [
  { prefix: '', language: 'en', add: 'Add', remove: 'Remove', quote: 'Get a quote', pilot: 'Shippy to Roady pilot', monthly: 'DKK 18,000', once: 'DKK 95,000', zero: 'DKK 0', excluded: 'Price on request · excluded from subtotal', interest: 'Expression of interest' },
  { prefix: 'da/', language: 'da', add: 'Tilføj', remove: 'Fjern', quote: 'Få et tilbud', pilot: 'Pilot fra Shippy til Roady', monthly: '18.000 kr.', once: '95.000 kr.', zero: '0 kr.', excluded: 'Efter tilbud · ikke med i subtotal', interest: 'Interessetilkendegivelse' },
];

for (const locale of locales) {
  test(`${locale.language}: build a solution and remove priced and unpriced choices`, async ({ page, context }, testInfo) => {
    const app = await startSite();
    try {
      await prepareContext(context, app.base);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      const base = app.base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk') + locale.prefix;
      const address = base + 'products/shippy/#supply-chain-offer';
      await page.goto(address);
      const builder = page.locator('[data-supply-builder]');
      const catalogue = builder.locator('[data-build-catalogue]');
      const summary = builder.locator('[data-build-summary]');
      const monthly = summary.locator('[data-build-monthly]');
      const once = summary.locator('[data-build-once]');
      const pilot = catalogue.locator('[data-build-card="pilot"]');
      const line = id => summary.locator(`[data-build-line="${id}"]`);
      const status = summary.getByRole('status');
      const writes = [];
      page.on('request', request => { if (request.method() === 'POST') writes.push(request.url()); });

      await expect(monthly).toHaveText(locale.monthly);
      await expect(once).toHaveText(locale.zero);
      if (testInfo.project.name === 'desktop') {
        await expect(pilot).toHaveAttribute('draggable', 'true');
        await pilot.dragTo(summary.getByRole('heading'), { sourcePosition: { x: 20, y: 20 } });
        await expect(once).toHaveText(locale.once);
        await pilot.dragTo(summary.getByRole('heading'), { sourcePosition: { x: 20, y: 20 } });
        await expect(line('pilot')).toHaveCount(1);
        await line('pilot').dragTo(catalogue.getByRole('heading', { level: 3 }), { sourcePosition: { x: 20, y: 15 } });
        await expect(line('pilot')).toHaveCount(0);
        await expect(once).toHaveText(locale.zero);
      }

      const addPilot = pilot.getByRole('button', { name: `${locale.add} ${locale.pilot}`, exact: true });
      if (testInfo.project.name === 'phone') await addPilot.tap();
      else {
        await addPilot.focus();
        await page.keyboard.press('Enter');
        await expect(pilot.getByRole('button', { name: `${locale.remove} ${locale.pilot}` })).toBeFocused();
      }
      await expect(once).toHaveText(locale.once);
      await expect(status).toContainText(locale.once);
      await catalogue.getByRole('button', { name: `${locale.add} Shippy`, exact: true }).click();
      await expect(line('shippy')).toContainText(locale.excluded);
      await catalogue.getByRole('button', { name: `${locale.add} Producey` }).click();
      await expect(line('producey')).toContainText(locale.interest);
      await expect(line('producey')).toContainText(locale.excluded);
      await catalogue.getByRole('button', { name: `${locale.add} Rasmus` }).click();
      await expect(line('rasmus')).toContainText(locale.excluded);
      await catalogue.getByRole('button', { name: `${locale.add} Mahad` }).click();
      await expect(line('rasmus')).toHaveCount(0);
      await expect(line('mahad')).toContainText(locale.excluded);
      await expect(monthly).toHaveText(locale.monthly);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
      const screenshot = testInfo.outputPath(`builder-${locale.language}-${testInfo.project.name}.png`);
      const preview = testInfo.project.name === 'phone' ? summary : builder;
      await preview.screenshot({ path: screenshot, style: '.site-header { visibility: hidden; } .builder-summary { position: static; }' });
      await testInfo.attach('Supply chain builder', { path: screenshot, contentType: 'image/png' });

      await line('pilot').getByRole('button', { name: `${locale.remove} ${locale.pilot}` }).click();
      await expect(line('pilot')).toHaveCount(0);
      await expect(line('shippy').getByRole('button')).toBeFocused();
      await expect(once).toHaveText(locale.zero);
      await expect(status).toContainText(locale.zero);
      await expect(line('shippy')).toContainText(locale.excluded);
      await expect(monthly).toHaveText(locale.monthly);
      await expect(page).toHaveURL(address);
      expect(writes).toEqual([]);
      await summary.getByRole('link', { name: locale.quote }).click();
      await expect(page).toHaveURL(base + 'contact/#book-demo-shippy');
      await expect(page.locator('#book-product')).toHaveValue('shippy');
      const request = await page.locator('#book-message').inputValue();
      expect(request).toContain('Shippy');
      expect(request).toContain('Producey');
      expect(request).toContain(locale.interest);
      expect(request).toContain('Mahad');
      expect(request).not.toContain('Rasmus');
      expect(request).not.toContain(locale.pilot);
    } finally { await app.close(); }
  });

  test(`${locale.language}: keep the pilot and Roady through a quote, Back and reload`, async ({ page, context }, testInfo) => {
    const app = await startSite();
    try {
      await prepareContext(context, app.base);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      const base = app.base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk') + locale.prefix;
      const address = base + 'products/shippy/#supply-chain-offer';
      const phone = testInfo.project.name === 'phone';
      await page.goto(address);
      const catalogue = page.locator('[data-build-catalogue]');
      const summary = page.locator('[data-build-summary]');
      const jump = catalogue.getByRole('link', { name: /price summary|prisoversigt/i });
      const toggle = async (id, count) => {
        const button = catalogue.locator(`[data-build-card="${id}"] button`);
        if (phone) {
          await button.tap();
          await expect(jump).toBeInViewport({ ratio: 1 });
          await expect(catalogue.locator('[data-build-count]')).toHaveText(String(count));
          expect((await jump.boundingBox()).height).toBeGreaterThanOrEqual(44);
          await button.tap({ trial: true });
        } else await button.click();
      };
      await toggle('pilot', 1);
      await toggle('roady', 2);
      await toggle('roady', 1);
      await toggle('roady', 2);
      if (phone) {
        await testInfo.attach('Roady selected', { body: await page.screenshot(), contentType: 'image/png' });
        await jump.tap();
        await expect(summary.getByRole('heading')).toBeInViewport();
        await expect(summary.locator('[data-build-monthly]')).toBeInViewport({ ratio: 1 });
        await expect(summary.locator('[data-build-once]')).toBeInViewport({ ratio: 1 });
      } else await expect(jump).toBeHidden();
      await expect(summary.getByRole('link', { name: locale.quote })).toBeInViewport({ ratio: 1 });

      const checkSelection = async () => {
        await expect(summary.locator('[data-build-line] strong')).toHaveText([locale.pilot, 'Roady']);
        await expect(summary.locator('[data-build-line="roady"]')).toContainText(locale.excluded);
        await expect(summary.locator('[data-build-once]')).toHaveText(locale.once);
        await expect(summary.locator('[data-build-monthly]')).toHaveText(locale.monthly);
      };
      await checkSelection();
      await summary.getByRole('link', { name: locale.quote }).click();
      await expect(page).toHaveURL(base + 'contact/#book-demo-shippy');
      await expect(page.locator('#book-product')).toHaveValue('shippy');
      const message = page.locator('#book-message');
      await expect(message).toBeEditable();
      const request = (await message.inputValue()).replaceAll('\u00a0', ' ');
      expect(request).toContain(locale.pilot);
      expect(request).toContain(`Roady — ${locale.excluded}`);
      expect(request).toContain(locale.once);
      expect(request).toContain(locale.monthly);
      await page.reload();
      await expect(message).toHaveValue(/Roady/);
      await page.goBack();
      await checkSelection();
      await page.reload();
      await checkSelection();
      await summary.locator('[data-build-line="pilot"] button').click();
      await page.reload();
      await expect(summary.locator('[data-build-line] strong')).toHaveText(['Roady']);
      await expect(summary.locator('[data-build-once]')).toHaveText(locale.zero);
    } finally { await app.close(); }
  });

  test(`${locale.language}: show line prices and the quote link without JavaScript`, async ({ browser, page }) => {
    const app = await startSite();
    const context = await browser.newContext({ javaScriptEnabled: false, viewport: page.viewportSize() });
    try {
      await prepareContext(context, app.base);
      const visitor = await context.newPage();
      const base = app.base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk') + locale.prefix;
      await visitor.goto(base + 'products/shippy/#supply-chain-offer');
      const builder = visitor.locator('[data-supply-builder]');
      await expect(builder.locator('[data-build-card="pilot"]')).toContainText(locale.once);
      await expect(builder.locator('[data-build-card="shippy"]')).toContainText(locale.excluded);
      await expect(builder.getByRole('button')).toHaveCount(0);
      await expect(builder.locator('[data-build-monthly]')).toBeHidden();
      await expect(builder.getByRole('link', { name: locale.quote })).toHaveAttribute('href', `/${locale.prefix}contact/#book-demo-shippy`);
    } finally { await context.close(); await app.close(); }
  });

  test(`${locale.language}: a complete selection fits the editable enquiry message`, async ({ page, context }) => {
    const app = await startSite();
    try {
      await prepareContext(context, app.base);
      const base = app.base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk') + locale.prefix;
      await page.goto(base + 'products/shippy/#supply-chain-offer');
      await page.locator('[data-build-toggle]').evaluateAll(buttons => buttons.forEach(button => button.click()));
      const names = await page.locator('[data-build-line] strong').allTextContents();
      await page.locator('[data-build-quote]').click();
      const field = page.locator('#book-message');
      // The contact page fills the message after it loads, so wait for it before reading.
      await expect.poll(() => field.inputValue()).toContain(names.at(-1));
      const message = await field.inputValue();
      for (const name of names) expect(message).toContain(name);
      expect(message.length).toBeLessThanOrEqual(await field.evaluate(node => node.maxLength));
    } finally { await app.close(); }
  });
}

test('with storage blocked, keep the selection in history and offer a copy for the form', async ({ page, context }) => {
  const app = await startSite();
  try {
    await prepareContext(context, app.base);
    await page.addInitScript(() => Object.defineProperty(window, 'sessionStorage', {
      get() { throw new DOMException('Storage blocked', 'SecurityError'); },
    }));
    await page.goto(app.base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk') + 'products/shippy/#supply-chain-offer');
    await page.locator('[data-build-card="pilot"] button').click();
    const jump = page.locator('.builder-jump a');
    if (await jump.isVisible()) {
      await jump.tap();
      // The jump opens a new history entry, and the page saves the selection there a few milliseconds later.
      await expect(page).toHaveURL(/#solution-summary$/);
      await expect.poll(() => page.evaluate(() => history.state?.shippyItems)).toEqual(['pilot']);
    }
    await page.reload();
    await expect(page.locator('[data-build-once]')).toHaveText('DKK 95,000');
    const copy = page.locator('[data-build-copy] textarea');
    await expect(copy).toBeVisible();
    await expect(copy).toHaveValue(/Shippy to Roady pilot/);
    await page.locator('[data-build-quote]').click();
    await expect(page.locator('#book-product')).toHaveValue('shippy');
    await expect(page.locator('#book-message')).toBeEditable();
    await page.goBack();
    await expect(page.locator('[data-build-once]')).toHaveText('DKK 95,000');
  } finally { await app.close(); }
});

test('an interrupted quote never prefills a later walkthrough', async ({ page, context }) => {
  const app = await startSite();
  try {
    await prepareContext(context, app.base);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(app.base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk') + 'products/shippy/#supply-chain-offer');
    await page.locator('[data-build-card="pilot"] button').click();
    // The first navigation ends before the form script can read the quote.
    await page.route('**/contact/', route => route.fulfill({ status: 503, contentType: 'text/html', body: 'Unavailable' }), { times: 1 });
    await page.locator('[data-build-quote]').click();
    await expect(page.locator('body')).toHaveText('Unavailable');
    await page.goBack();
    await expect(page.locator('[data-build-once]')).toHaveText('DKK 95,000');
    await page.locator('.cta-night [data-link-to="contact-shippy"]').click();
    await expect(page.locator('#book-product')).toHaveValue('shippy');
    await expect(page.locator('#book-message')).toHaveValue('');
    await page.goBack();
    await page.locator('[data-build-quote]').click();
    await expect(page.locator('#book-message')).toHaveValue(/95,000/);
  } finally { await app.close(); }
});

test('a recovered tab keeps removals and drops a cancelled modified click before a walkthrough', async ({ page, context }) => {
  const app = await startSite();
  try {
    await prepareContext(context, app.base);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(app.base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk') + 'products/shippy/#supply-chain-offer');
    await page.evaluate(() => {
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (this !== sessionStorage) return set.call(this, key, value);
        Storage.prototype.setItem = set;
        throw new DOMException('Full', 'QuotaExceededError');
      };
    });
    const pilot = page.locator('[data-build-card="pilot"] button');
    await pilot.click();
    await expect(page.locator('[data-build-copy]')).toBeVisible();
    await pilot.click();
    await page.reload();
    await expect(page.locator('[data-build-once]')).toHaveText('DKK 0');
    await expect(page.locator('[data-build-copy]')).toBeHidden();

    await page.locator('[data-build-card="roady"] button').click();
    await page.evaluate(() => {
      sessionStorage.setItem('mr-software-shippy-quote', 'Old quote');
      const link = document.querySelector('[data-build-quote]');
      link.addEventListener('click', event => event.preventDefault(), { once: true });
      link.dispatchEvent(new MouseEvent('click', { ctrlKey: true, cancelable: true }));
    });
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem('mr-software-shippy-quote'))).toBeNull();
    await page.locator('.hero-actions [data-link-to="contact-shippy"]').click();
    await expect(page.locator('#book-message')).toHaveValue('');
  } finally { await app.close(); }
});
