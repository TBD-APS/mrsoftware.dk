import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { localeHome, publicLocales } from '../../tools/azure-locales.mjs';
import { createAzurePublicOrigin } from '../../tools/azure-public-origin.mjs';
import { packageAzurePublic } from '../../tools/package-azure-public.mjs';

let temp, server, origin;
test.beforeAll(async () => {
  temp = await mkdtemp(join(tmpdir(), 'public-order-map-'));
  const root = join(temp, 'bundle');
  await packageAzurePublic(root, undefined, { profile: 'minimum' });
  server = createAzurePublicOrigin(root, { profile: 'minimum' });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  origin = 'http://127.0.0.1:' + server.address().port;
});
test.afterAll(async () => {
  if (server) await new Promise(resolve => { server.close(resolve); server.closeAllConnections(); });
  if (temp) await rm(temp, { recursive: true, force: true });
});

test('from the home page to a handover and the Shippy enquiry, without sending anything', async ({page}) => {
  const unexpected = [];
  page.on('request', request => {
    if (new URL(request.url()).origin !== origin || request.method() !== 'GET') unexpected.push(request.url());
  });
  await page.addInitScript(() => localStorage.setItem('mr-software-consent-4','necessary'));
  await page.goto(origin+'/da/');
  await page.getByRole('link', {name:'Følg en eksempelordre på kortet'}).click();
  await expect(page).toHaveURL(origin+'/da/products/shippy/#order-map');
  const story = page.locator('#order-map');
  await expect(story.getByRole('group')).toHaveAccessibleName('Eksempelordre · MR-10482');
  await expect(story.locator('.mo-map')).toBeInViewport();
  await expect(story.locator('.mo-pin-2 .mo-marker')).toBeVisible();
  await story.locator('label').first().click();
  await expect(story.locator('.mo-pin-0 .mo-marker')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(story.locator('.mo-pin-1 .mo-marker')).toBeVisible();
  await expect(story.locator('.mo-leg-2')).toHaveCSS('stroke-dasharray', /6px/);
  await story.locator('label').last().click();
  await expect(story.locator('.mo-pin-3 .mo-marker')).toBeVisible();
  await expect(story.locator('.mo-leg-3')).toHaveCSS('stroke-dasharray', 'none');
  await story.getByRole('link').click();
  await expect(page).toHaveURL(origin+'/da/contact/?product=shippy');
  await expect(page.locator('#enquiry [name="product"]')).toHaveValue('shippy');
  expect(unexpected).toEqual([]);
});

test('the order works in every public language and with scripts off', async ({browser, isMobile}) => {
  const page = await browser.newPage({ javaScriptEnabled:false, reducedMotion:'reduce',
    viewport: isMobile ? {width:320,height:740} : {width:1280,height:800} });
  try {
    for (const locale of publicLocales) {
      await page.goto(origin+localeHome(locale)+'products/shippy/#order-map');
      const story = page.locator('#order-map');
      await expect(story.getByRole('radio')).toHaveCount(4);
      await story.locator('label').last().click();
      await expect(story.locator('.mo-pin-3 .mo-marker')).toBeVisible();
      await expect(story.locator('.mo-marker:visible')).toHaveCount(1);
      expect(await story.evaluate(el => [el, ...el.querySelectorAll('label, .mo-info')].every(node =>
        node.scrollWidth <= node.clientWidth+1) && document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
  } finally { await page.close(); }
});
