import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { createAzurePublicOrigin } from '../../tools/azure-public-origin.mjs';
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

for (const [locale, path, name] of [['en', '/', 'Write on WhatsApp'], ['da', '/da/', 'Skriv på WhatsApp']]) {
  test(`whatsapp contact: a visitor can write to us from the ${locale} front page`, async ({ page }) => {
    // Nothing reaches WhatsApp before the click; the click itself is answered here.
    const outside = [];
    await page.context().route(url => url.origin !== origin, route => {
      outside.push({ url: route.request().url(), referer: route.request().headers().referer });
      return route.fulfill({ contentType: 'text/html', body: 'WhatsApp' });
    });
    await page.addInitScript(() => localStorage.setItem('mr-software-consent-4', 'necessary'));
    await page.goto(origin + path);
    // With a number, the hero's contact button leads to the form, WhatsApp and the email address, not straight to the form.
    await page.locator('#hero a[href="#contact"]').click();
    const button = page.locator('#contact').getByRole('link', { name });
    await expect(button).toBeInViewport();
    await expect(page.locator('#contact [data-home-field="contact.cta"]')).toBeInViewport();
    expect((await button.boundingBox()).height).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    expect(outside).toEqual([]);
    await button.click();
    await page.waitForURL('https://wa.me/4512345678');
    expect(outside).toEqual([{ url: 'https://wa.me/4512345678', referer: undefined }]);
  });
}
