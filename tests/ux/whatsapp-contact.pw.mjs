import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { localeHome, publicLocales } from '../../tools/azure-locales.mjs';
import { createAzurePublicOrigin } from '../../tools/azure-public-origin.mjs';
import { copy } from '../../tools/azure-site-copy.mjs';
import { packageAzurePublic } from '../../tools/package-azure-public.mjs';

let server, origin, temp;
test.beforeAll(async () => {
  temp = await mkdtemp(join(tmpdir(), 'public-whatsapp-'));
  await packageAzurePublic(join(temp, 'bundle'), undefined, { profile: 'minimum', whatsapp: '4512345678' });
  server = createAzurePublicOrigin(join(temp, 'bundle'), { profile: 'minimum' });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  origin = 'http://127.0.0.1:' + server.address().port;
});
test.afterAll(async () => {
  if (server) await new Promise(resolve => { server.close(resolve); server.closeAllConnections(); });
  await rm(temp, { recursive: true, force: true });
});

// Nothing reaches WhatsApp before the click; the click itself is answered here.
async function watchOutside(page) {
  const outside = [];
  await page.context().route(url => url.origin !== origin, route => {
    outside.push({ url: route.request().url(), referer: route.request().headers().referer });
    return route.fulfill({ contentType: 'text/html', body: 'WhatsApp' });
  });
  await page.addInitScript(() => localStorage.setItem('mr-software-consent-4', 'necessary'));
  return outside;
}
const sideways = page => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

for (const [locale, path, name] of [['en', '/', 'Write on WhatsApp'], ['da', '/da/', 'Skriv på WhatsApp']]) {
  test(`whatsapp contact: a visitor can write to us from the ${locale} front page`, async ({ page }) => {
    const outside = await watchOutside(page);
    await page.goto(origin + path);
    // With a number, the hero's contact button leads to the form, WhatsApp and the email address, not straight to the form.
    await page.locator('#hero a[href="#contact"]').click();
    const button = page.locator('#contact').getByRole('link', { name });
    await expect(button).toBeInViewport();
    await expect(page.locator('#contact [data-home-field="contact.cta"]')).toBeInViewport();
    expect((await button.boundingBox()).height).toBeGreaterThanOrEqual(44);
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    expect(outside).toEqual([]);
    await button.click();
    await page.waitForURL('https://wa.me/4512345678');
    expect(outside).toEqual([{ url: 'https://wa.me/4512345678', referer: undefined }]);
  });
}

for (const locale of publicLocales) {
  test(`whatsapp contact: a visitor can ask about a product from the ${locale} product pages`, async ({ page }) => {
    const outside = await watchOutside(page);
    const buttons = page.getByRole('link', { name: copy[locale].whatsapp });
    for (const id of ['tradey', 'producey', 'shippy', 'roady']) {
      await page.goto(`${origin}${localeHome(locale)}products/${id}/`);
      await expect(buttons).toHaveCount(2);
      const form = `a.button[href$="contact/?product=${id}"]`;
      // The order map has its own form link between the two WhatsApp groups.
      if (id === 'shippy') await expect(page.locator('#order-map').locator(form)).toHaveCount(1);
      for (const section of ['.minimum-hero', '.page-body']) {
        const group = page.locator(`main ${section} .minimum-hero-actions`);
        await expect(group).toHaveCount(1);
        const button = group.getByRole('link', { name: copy[locale].whatsapp });
        await button.scrollIntoViewIfNeeded();
        await expect(button).toBeInViewport();
        await expect(group.locator(form)).toBeInViewport();
        expect((await button.boundingBox()).height).toBeGreaterThanOrEqual(44);
        await expect(button).toHaveCSS('text-decoration-line', 'none');
      }
      expect(await sideways(page), id).toBeLessThanOrEqual(0);
    }
    expect(outside).toEqual([]);
    await buttons.first().click();
    await page.waitForURL(/^https:\/\/wa\.me\//);
    expect(outside).toHaveLength(1);
    expect(outside[0].referer).toBeUndefined();
    const opened = new URL(outside[0].url);
    expect(opened.pathname).toBe('/4512345678');
    expect(opened.searchParams.get('text')).toContain('Roady');
  });
}
