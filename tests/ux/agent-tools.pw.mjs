import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { createAzurePublicOrigin } from '../../tools/azure-public-origin.mjs';
import { packageAzurePublic } from '../../tools/package-azure-public.mjs';

// Stands in for Chrome's document.modelContext, so the test runs whether or not this Chrome ships WebMCP.
function installModelContext() {
  const tools = new Map();
  Object.defineProperty(Document.prototype, 'modelContext', { configurable: true, get: () => ({
    registerTool(tool, { signal } = {}) {
      tools.set(tool.name, tool);
      signal?.addEventListener('abort', () => tools.delete(tool.name), { once: true });
      return Promise.resolve();
    },
  }) });
  window.__agent = {
    names: () => [...tools.keys()],
    hints: name => tools.get(name)?.annotations,
    call: async (name, input) => JSON.parse(JSON.stringify(await tools.get(name).execute(input, { signal: new AbortController().signal }))),
  };
}
function removeModelContext() {
  for (const target of [Document.prototype, Navigator.prototype])
    Object.defineProperty(target, 'modelContext', { configurable: true, get: () => undefined });
}

let server, origin, temp;
test.beforeAll(async () => {
  temp = await mkdtemp(join(tmpdir(), 'public-agent-tools-'));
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

async function open(page, path, install) {
  const problems = [];
  page.on('pageerror', error => problems.push(error.message));
  page.on('request', request => { if (new URL(request.url()).origin !== origin) problems.push(request.url()); });
  await page.addInitScript(install);
  expect((await page.goto(origin + path)).status()).toBe(200);
  return problems;
}

for (const [locale, path, demoSubject] of [['en', '/', 'Roady%20demo'], ['da', '/da/', 'Roady-demo'], ['sv', '/sv/', 'Roady-demo']]) {
  test(`agent tools: an agent in the browser reads the ${locale} front page`, async ({ page }) => {
    const problems = await open(page, path, installModelContext);
    await expect.poll(() => page.evaluate(() => window.__agent.names())).toEqual(['list_products', 'get_product', 'get_contact']);
    for (const name of ['list_products', 'get_product', 'get_contact'])
      expect(await page.evaluate(name => window.__agent.hints(name), name)).toEqual({ readOnlyHint: true, untrustedContentHint: false });

    // What the tools return is exactly what the page shows.
    const shown = await page.locator('#products li[id]').evaluateAll(items => items.map(item => ({
      id: item.id, name: item.querySelector('h3').textContent.trim(), summary: item.querySelector('p').textContent.trim() })));
    expect(shown.map(product => product.id)).toEqual(['tradey', 'producey', 'shippy', 'roady']);
    const home = 'https://mrsoftware.dk' + path;
    const listed = await page.evaluate(() => window.__agent.call('list_products', {}));
    expect(listed).toEqual({ language: locale, products: shown.map(product => ({ ...product, url: home + 'products/' + product.id + '/' })) });
    expect(await page.evaluate(() => window.__agent.call('get_product', { id: 'roady' })))
      .toEqual({ language: locale, ...shown[3], url: home + 'products/roady/' });
    expect((await page.evaluate(() => window.__agent.call('get_product', { id: 'workslip' }))).error.code).toBe('invalid_arguments');
    expect((await page.evaluate(() => window.__agent.call('get_product', {}))).error.code).toBe('invalid_arguments');

    const contact = await page.evaluate(() => window.__agent.call('get_contact', {}));
    expect(contact).toEqual({
      language: locale,
      email: (await page.locator('[data-home-field="contact.cta"]').getAttribute('href')).replace(/^mailto:/, '').split('?')[0],
      whatsapp: await page.locator('#contact [data-contact="whatsapp"]').getAttribute('href'),
      contact: (await page.locator('[data-home-field="contact.intro"]').textContent()).trim(),
      demo: (await page.locator('[data-home-field="demo.intro"]').textContent()).trim(),
      demoLink: await page.locator('[data-home-field="demo.cta"]').getAttribute('href'),
      pricing: (await page.locator('[data-home-field="pricing.intro"]').textContent()).trim(),
    });
    expect(problems).toEqual([]);
  });
}

test('agent tools: a browser without WebMCP shows the same page with no error', async ({ page }) => {
  const problems = await open(page, '/', removeModelContext);
  await expect(page.locator('#products li[id]')).toHaveCount(4);
  await page.waitForLoadState('networkidle');
  expect(problems).toEqual([]);
});

test('agent tools: pages other than the front pages load only the consent script', async ({ page }) => {
  for (const [path, status] of [['/privacy-policy/', 200], ['/da/privacy-policy/', 200], ['/sikkerhed-og-dataprivatliv/', 200], ['/products/tradey/', 200], ['/unknown/', 404]]) {
    expect((await page.goto(origin + path)).status(), path).toBe(status);
    expect(await page.locator('script[src]').evaluateAll(scripts => scripts.map(script => script.getAttribute('src'))), path)
      .toEqual(['/js/consent.js']);
  }
});
