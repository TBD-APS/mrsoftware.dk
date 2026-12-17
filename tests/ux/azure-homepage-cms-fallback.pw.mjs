import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { buildAzureHomeCatalogue } from '../../tools/platform-azure-home-catalogue.mjs';
import { createAzurePublicOrigin } from '../../tools/azure-public-origin.mjs';
import { packageAzurePublic } from '../../tools/package-azure-public.mjs';
import { createPublicHomeReader, createPublicHomeRelay, homeRevisionHeader, PublicHomeUnavailable } from '../../tools/azure-home-publication.mjs';

const seed = JSON.parse(await readFile(new URL('../../tools/azure-homepage-content.json', import.meta.url), 'utf8'));
const specs = buildAzureHomeCatalogue(seed).documents['home-page'].fields;
const catalogueVersion = 'a'.repeat(64);
const revision = '12345678-4321-4678-8765-123456789012';
const heroField = specs.find(spec => spec.label === 'Intro · Overskrift').id;
const publishedHero = { en: 'Published English homepage', da: 'Publiceret dansk forside' };

// Same synthetic clock as the Node publication checks: refresh after 3, keep the
// last publication for 12, then the built-in page. Units are the test clock, not wall time.
const timing = { ttl: 3, maxStale: 12 };

function publishedPayload() {
  const value = {
    revision, catalogueVersion, fields: Object.fromEntries(['da', 'en'].map(locale => [locale,
      Object.fromEntries(specs.map(spec => [spec.id, { ...spec.defaults[locale] }]))])),
  };
  value.fields.en[heroField].text = publishedHero.en;
  value.fields.da[heroField].text = publishedHero.da;
  return value;
}

async function startHomepage(initial) {
  const temp = await mkdtemp(join(tmpdir(), 'public-home-outage-'));
  const bundle = join(temp, 'bundle');
  await packageAzurePublic(bundle, undefined, { profile: 'minimum' });
  let now = 0;
  let outages = 0;
  let current = initial;
  const options = { now: () => now, ...timing };
  const relay = createPublicHomeRelay('https://private.cms.invalid', catalogueVersion, async () => (
    current === 'outage' ? new Response(null, { status: 503 }) : Response.json(current)
  ), options);
  const reader = createPublicHomeReader(catalogueVersion, () => relay(), options);
  const homepage = async locale => {
    try {
      return await reader(locale);
    } catch (error) {
      if (error instanceof PublicHomeUnavailable) outages += 1;
      throw error;
    }
  };
  const server = createAzurePublicOrigin(bundle, { profile: 'minimum', homepage });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    origin: 'http://127.0.0.1:' + server.address().port,
    outages: () => outages,
    at(time) { now = time; },
    interrupt() { current = 'outage'; },
    async close() {
      await new Promise(resolve => {
        server.close(resolve);
        server.closeAllConnections();
      });
      await rm(temp, { recursive: true, force: true });
    },
  };
}

function listen(page, origin) {
  const external = [];
  const pageErrors = [];
  page.on('request', request => {
    if (new URL(request.url()).origin !== origin) external.push(request.url());
  });
  page.on('pageerror', error => pageErrors.push(String(error)));
  return { external, pageErrors };
}

async function expectNoOverflow(page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}

async function expectVisibleKeyboardFocus(page, { local, labels, demoCta, contactCta }) {
  const focused = [];
  for (let step = 0; step < 20 && focused.at(-1)?.href !== 'mailto:wp@mrsoftware.dk'; step++) {
    await page.keyboard.press('Tab');
    const focus = page.locator(':focus');
    await expect(focus).toHaveCount(1);
    await expect(focus).toHaveCSS('outline-style', 'solid');
    expect(Number.parseFloat(await focus.evaluate(el => getComputedStyle(el).outlineWidth))).toBeGreaterThanOrEqual(2);
    focused.push({
      text: (await focus.innerText()).replaceAll(/\s+/g, ' ').trim(),
      href: await focus.getAttribute('href'),
    });
  }
  const subject = local === '/da/' ? 'Roady-demo' : 'Roady%20demo';
  expect(focused[0]?.href).toBe('#main');
  expect(focused.map(item => item.href)).toEqual(expect.arrayContaining([
    local + '#products', local + '#demo', local + '#pricing', local + '#contact', '#products',
    'mailto:wp@mrsoftware.dk?subject=' + subject, 'mailto:wp@mrsoftware.dk',
  ]));
  expect(focused.map(item => item.text)).toEqual(expect.arrayContaining([...labels, demoCta, contactCta]));
}

async function expectBundledPage(page, locale, labels) {
  const navName = locale === 'da' ? 'Hovednavigation' : 'Main navigation';
  await expect(page.locator('html')).toHaveAttribute('lang', locale);
  await expect(page.locator('h1')).toHaveText(seed.locales[locale].hero.title);
  await expect(page.getByRole('navigation', { name: navName }).getByRole('link')).toHaveText(labels);
  await expect(page.locator('[data-home-module]')).toHaveCount(6);
  await expect(page.locator('#proof')).toContainText('Workslip');
  await expect(page.locator('script, iframe, form')).toHaveCount(0);
  await expect(page.locator('body')).not.toContainText(publishedHero[locale]);
}

const locales = [
  ['en', '/', ['Products', 'Demo', 'Pricing', 'Contact'], 'Request a Roady demo', 'Contact MR Software'],
  ['da', '/da/', ['Produkter', 'Demo', 'Priser', 'Kontakt'], 'Bed om en Roady-demo', 'Kontakt MR Software'],
];

for (const [locale, path, labels, demoCta, contactCta] of locales) {
  test(`Azure homepage CMS outage: ${locale} cold start serves the built-in page and keyboard focus`, async ({ page }, testInfo) => {
    expect(page.viewportSize().width).toBe(testInfo.project.name === 'phone' ? 390 : 1440);
    const site = await startHomepage('outage');
    const seen = listen(page, site.origin);
    try {
      const response = await page.goto(site.origin + path);
      expect(response.status()).toBe(200);
      expect(response.headers()[homeRevisionHeader] ?? null).toBe(null);
      expect(site.outages()).toBeGreaterThan(0);
      await expectBundledPage(page, locale, labels);
      await expectNoOverflow(page);
      await expectVisibleKeyboardFocus(page, { local: path, labels, demoCta, contactCta });
      await expectNoOverflow(page);
      expect(seen.external).toEqual([]);
      expect(seen.pageErrors).toEqual([]);
    } finally {
      await site.close();
    }
  });

  test(`Azure homepage CMS outage: ${locale} keeps the last publication, then the built-in page`, async ({ page }, testInfo) => {
    expect(page.viewportSize().width).toBe(testInfo.project.name === 'phone' ? 390 : 1440);
    const site = await startHomepage(publishedPayload());
    const seen = listen(page, site.origin);
    try {
      const live = await page.goto(site.origin + path);
      expect(live.status()).toBe(200);
      expect(live.headers()[homeRevisionHeader]).toBe(revision);
      await expect(page.locator('h1')).toHaveText(publishedHero[locale]);
      expect(site.outages()).toBe(0);

      site.interrupt();
      site.at(timing.ttl + 1);
      const stale = await page.goto(site.origin + path);
      expect(stale.status()).toBe(200);
      expect(stale.headers()[homeRevisionHeader]).toBe(revision);
      await expect(page.locator('h1')).toHaveText(publishedHero[locale]);
      expect(site.outages()).toBe(0);
      await expectNoOverflow(page);
      await expectVisibleKeyboardFocus(page, { local: path, labels, demoCta, contactCta });

      site.at(timing.maxStale + 1);
      const fallback = await page.goto(site.origin + path);
      expect(fallback.status()).toBe(200);
      expect(fallback.headers()[homeRevisionHeader] ?? null).toBe(null);
      expect(site.outages()).toBeGreaterThan(0);
      await expectBundledPage(page, locale, labels);
      await expectNoOverflow(page);
      await expectVisibleKeyboardFocus(page, { local: path, labels, demoCta, contactCta });
      await expectNoOverflow(page);
      expect(seen.external).toEqual([]);
      expect(seen.pageErrors).toEqual([]);
    } finally {
      await site.close();
    }
  });
}
