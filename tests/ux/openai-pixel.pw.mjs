// OpenAI's pixel for our ads in ChatGPT, with the switch on. It is off (openAiAds in tools/azure-minimum-pages.mjs), and
// every other journey runs without it. OpenAI, the other tags and Saley are stand-ins: no event leaves the machine.
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { localeHome, publicLocales } from '../../tools/azure-locales.mjs';
import { createAzurePublicOrigin } from '../../tools/azure-public-origin.mjs';
import { packageAzurePublic } from '../../tools/package-azure-public.mjs';

const script = 'https://bzrcdn.openai.com/sdk/oaiq.min.js';
const pixelId = '6ZwSr3U4EYjiJ3xtDvBmAv';
// The yes first, then the start, which reports the page by itself. So no page view is added.
const started = [['consent', true], ['init', { pixelId }]];
const form = ['measure', 'lead_created', { type: 'customer_action' }];
const [key, keyWithout] = ['mr-software-consent-7', 'mr-software-consent-6'];

const servers = {};
let temp;
async function serve(name, options) {
  await packageAzurePublic(join(temp, name), undefined, { profile: 'minimum', ...options });
  const server = createAzurePublicOrigin(join(temp, name), { profile: 'minimum', ...options });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  servers[name] = { server, origin: 'http://127.0.0.1:' + server.address().port };
}
test.beforeAll(async () => {
  temp = await mkdtemp(join(tmpdir(), 'public-openai-'));
  await serve('on', { openAi: true });
  await serve('off');
});
test.afterAll(async () => {
  for (const { server } of Object.values(servers)) await new Promise(resolve => { server.close(resolve); server.closeAllConnections(); });
  await rm(temp, { recursive: true, force: true });
});

// Every request to OpenAI that the browser lets out, and every error. `arrives` holds the pixel's script back.
async function watch(page, { arrives, container = '' } = {}) {
  const openAi = [], errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (/Content Security Policy/i.test(message.text())) errors.push(message.text()); });
  for (const host of ['https://connect.facebook.net/**', 'https://www.googletagmanager.com/**'])
    await page.route(host, route => route.fulfill({ contentType: 'text/javascript', body: route.request().url().includes('gtm.js') ? container : '' }));
  await page.route(/^https:\/\/[^/]*openai\.com\//, async route => {
    openAi.push(route.request().url());
    if (route.request().url() === script) await arrives;
    await route.fulfill({ contentType: 'text/javascript', body: 'window.oaiqStandIn = true;' });
  });
  return { openAi, errors };
}
// What the pixel is told, or null on a page that never made its queue.
const told = page => page.evaluate(() => window.oaiq?.q.map(call => [...call]) ?? null);
const kept = page => page.evaluate(() => [Object.keys(localStorage).toSorted(), Object.keys(sessionStorage)]);
const banner = page => page.getByRole('dialog', { name: 'Cookies' });
const press = (page, name) => banner(page).getByRole('button', { name, exact: true }).click();
const settings = page => page.locator('[data-consent="open"]').click();
const sendForm = page => page.evaluate(() => document.dispatchEvent(new CustomEvent('enquiry-sent', { detail: 'Shippy' })));
// An answer from an earlier visit. With readOnly, neither a new answer nor a removal sticks, so a page stays after a no.
const before = (page, name, value, { readOnly = false } = {}) => page.addInitScript(([name, value, readOnly]) => {
  if (!document.cookie.includes('seeded')) {
    localStorage.setItem(name, value);
    document.cookie = 'seeded=1; path=/';
  }
  if (readOnly) for (const method of ['setItem', 'removeItem']) Storage.prototype[method] = () => { throw new DOMException('Read-only', 'SecurityError'); };
}, [name, value, readOnly]);
const held = () => { let release; const arrives = new Promise(resolve => { release = resolve; }); return { arrives, release }; };

for (const [locale, path, labels] of [
  ['en', '/', { allow: 'Accept', necessary: 'Only necessary' }],
  ['da', '/da/', { allow: 'Accepter', necessary: 'Kun nødvendige' }],
]) {
  test(`OpenAI pixel: the ${locale} question names OpenAI, and nothing loads before an answer or after a no`, async ({ page }) => {
    const { openAi, errors } = await watch(page);
    await page.goto(servers.on.origin + path);
    await expect(banner(page)).toContainText('OpenAI');
    await page.waitForLoadState('networkidle');
    expect(await told(page)).toBeNull();
    await press(page, labels.necessary);
    await sendForm(page);
    await page.goto(servers.on.origin + path + 'contact/');
    await expect(banner(page)).toBeHidden();
    await page.waitForLoadState('networkidle');
    expect(await told(page)).toBeNull();
    expect(await kept(page)).toEqual([[key], []]);
    expect(await page.context().cookies()).toEqual([]);
    expect(openAi).toEqual([]);
    expect(errors).toEqual([]);
  });

  test(`OpenAI pixel: after a yes every ${locale} page starts it once, and a no removes what it left`, async ({ page }) => {
    const { openAi, errors } = await watch(page);
    await page.goto(servers.on.origin + path);
    await press(page, labels.allow);
    await expect.poll(() => told(page)).toEqual(started);
    await page.goto(servers.on.origin + path + 'products/shippy/');
    await expect(banner(page)).toBeHidden();
    await expect.poll(() => told(page)).toEqual(started);
    expect(openAi).toEqual([script, script]);

    const { origin } = servers.on;
    await page.context().addCookies([...['__obref', '__oppref', '__oppcref', '__oaiq_consent', '_fbp', 'kept']].map(name => ({ name, value: 'a', url: origin })));
    await page.evaluate(id => { localStorage.setItem('oaiq_consent', 'true'); sessionStorage.setItem('oaiq_cs:' + id, 'a'); }, pixelId);
    openAi.length = 0;
    await settings(page);
    await Promise.all([page.waitForEvent('load'), press(page, labels.necessary)]);
    await page.waitForLoadState('networkidle');
    expect(await told(page)).toBeNull();
    expect((await page.context().cookies()).map(cookie => cookie.name)).toEqual(['kept']);
    expect(await kept(page)).toEqual([[key], []]);
    expect(openAi).toEqual([]);

    // A new yes starts it again, told of that yes first: the pixel may still hold a no of its own from the shop.
    await settings(page);
    await press(page, labels.allow);
    await expect.poll(() => told(page)).toEqual(started);
    expect(openAi).toEqual([script]);
    expect(errors).toEqual([]);
  });
}

test('OpenAI pixel: the question fits a small phone in every language', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  for (const locale of publicLocales) {
    await page.goto(servers.on.origin + localeHome(locale));
    await expect(page.locator('#consent')).toContainText('OpenAI');
    const buttons = page.locator('#consent .button, #consent [data-consent="choose"]');
    for (const box of await buttons.evaluateAll(nodes => nodes.map(node => ({ bottom: node.getBoundingClientRect().bottom, whole: node.scrollWidth <= node.clientWidth })))) {
      expect(box.whole, locale).toBe(true);
      expect(box.bottom, locale).toBeLessThanOrEqual(568);
    }
  }
});

for (const name of ['mr-software-consent', 'mr-software-consent-5', keyWithout]) {
  test(`OpenAI pixel: an Allow stored as ${name} did not cover OpenAI, so the page asks; a no still counts`, async ({ page, browser }) => {
    const { openAi } = await watch(page);
    await before(page, name, 'allow');
    await page.goto(servers.on.origin + '/');
    await expect(banner(page)).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(await told(page)).toBeNull();
    // A no to the new question takes the old yes back as well.
    await Promise.all([page.waitForEvent('load'), press(page, 'Only necessary')]);
    expect(await kept(page)).toEqual([[key], []]);

    const other = await browser.newPage();
    const second = await watch(other);
    await before(other, name, 'necessary');
    await other.goto(servers.on.origin + '/');
    await other.waitForLoadState('networkidle');
    await expect(banner(other)).toBeHidden();
    expect(await told(other)).toBeNull();
    await other.close();
    expect([...openAi, ...second.openAi]).toEqual([]);
  });
}

test('OpenAI pixel: who accepted statistics only said no to ads, and is not asked again', async ({ page }) => {
  const { openAi } = await watch(page, { container: 'window.containerStandIn = true;' });
  await before(page, keyWithout, 'statistics');
  await page.goto(servers.on.origin + '/');
  await expect.poll(() => page.evaluate(() => window.containerStandIn)).toBe(true);
  await expect(banner(page)).toBeHidden();
  await sendForm(page);
  expect(await told(page)).toBeNull();
  // Taking statistics back too leaves no answer behind under the older name.
  await settings(page);
  await Promise.all([page.waitForEvent('load'), press(page, 'Only necessary')]);
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual({ [key]: 'necessary' });
  expect(openAi).toEqual([]);
});

// Whatever runs on the page, only a yes to ads opens the hosts, and the setting that reads the page's details never opens.
const tries = ['https://bzr.openai.com/v1/sdk/events', `https://bzrcdn.openai.com/pixel-config/v1/${pixelId}.json`];
const trying = `window.tried = Promise.all(${JSON.stringify(tries)}.map(url => fetch(url, { method: 'POST', mode: 'no-cors' }).then(() => true, () => false)));`;
for (const [answer, reports] of [['statistics', false], ['marketing', true], ['allow', true]]) {
  test(`OpenAI pixel: with ${answer} accepted its reports are ${reports ? 'let out' : 'closed in'}, and its setting is never read`, async ({ page }) => {
    const { openAi } = await watch(page, { container: trying });
    await before(page, key, answer);
    await page.goto(servers.on.origin + '/');
    await expect.poll(() => page.evaluate(() => window.tried)).toEqual([reports, false]);
    await expect.poll(() => openAi.toSorted()).toEqual(reports ? [tries[0], script] : []);
  });
}

test('OpenAI pixel: a no while its script is on its way leaves it with nothing to report, also where the page stays', async ({ page }) => {
  const { arrives, release } = held();
  const { openAi, errors } = await watch(page, { arrives });
  await before(page, key, 'allow', { readOnly: true });
  await page.goto(servers.on.origin + '/', { waitUntil: 'domcontentloaded' });
  await expect.poll(() => openAi).toEqual([script]);
  await settings(page);
  await press(page, 'Only necessary');
  release();
  await expect.poll(() => page.evaluate(() => window.oaiqStandIn)).toBe(true);
  await page.waitForLoadState('networkidle');
  await sendForm(page);
  expect(await told(page)).toEqual([]);
  // A later yes on the same page starts the script that is already here.
  await settings(page);
  await press(page, 'Accept');
  expect(await told(page)).toEqual(started);
  expect(openAi).toEqual([script]);
  expect(errors).toEqual([]);
});

test('OpenAI pixel: a no and a new yes while its script is on its way start it once', async ({ page }) => {
  const { arrives, release } = held();
  const { openAi } = await watch(page, { arrives });
  await before(page, key, 'allow', { readOnly: true });
  await page.goto(servers.on.origin + '/', { waitUntil: 'domcontentloaded' });
  await expect.poll(() => openAi).toEqual([script]);
  // A form sent before the no was covered by the yes, but is not reported after the visitor took it back.
  await sendForm(page);
  for (const answer of ['Only necessary', 'Accept']) {
    await settings(page);
    await press(page, answer);
  }
  release();
  await expect.poll(() => told(page)).toEqual(started);
  expect(openAi).toEqual([script]);
});

test('OpenAI pixel: a form sent while its script is on its way is counted once it has started', async ({ page }) => {
  const { arrives, release } = held();
  await watch(page, { arrives });
  await page.goto(servers.on.origin + '/');
  await press(page, 'Accept');
  await sendForm(page);
  expect(await told(page)).toEqual([]);
  release();
  await expect.poll(() => told(page)).toEqual([...started, form]);
});

test('OpenAI pixel: a page that cannot start again switches it off, and a form sent afterwards is not reported', async ({ page }) => {
  const { openAi } = await watch(page);
  await before(page, key, 'allow', { readOnly: true });
  await page.goto(servers.on.origin + '/');
  await expect.poll(() => told(page)).toEqual(started);
  await page.context().addCookies([{ name: '__obref', value: 'a', url: servers.on.origin }]);
  await settings(page);
  await press(page, 'Only necessary');
  await sendForm(page);
  expect(await told(page)).toEqual([...started, ['consent', false]]);
  expect((await page.context().cookies()).map(cookie => cookie.name)).toEqual(['seeded']);
  await settings(page);
  await press(page, 'Accept');
  expect(await told(page)).toEqual([...started, ['consent', false], ['consent', true]]);
  expect(openAi).toEqual([script]);
});

test('OpenAI pixel: a browser that keeps no answer is asked on every page, and only a yes on that page starts it', async ({ page }) => {
  const { openAi } = await watch(page);
  await page.addInitScript(() => {
    for (const method of ['getItem', 'setItem']) Storage.prototype[method] = () => { throw new DOMException('Refused', 'SecurityError'); };
  });
  await page.goto(servers.on.origin + '/');
  await press(page, 'Accept');
  await expect.poll(() => told(page)).toEqual(started);
  await page.goto(servers.on.origin + '/products/shippy/');
  await expect(banner(page)).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(await told(page)).toBeNull();
  expect(openAi).toEqual([script]);
});

test('OpenAI pixel: one enquiry counts once, when Saley has confirmed it, and nothing the visitor wrote goes along', async ({ page }) => {
  const visitor = { name: 'Synthetic Prospect', company: 'Example Company', email: 'prospect@example.test', message: 'Written by hand.' };
  await watch(page);
  const { origin } = servers.on;
  const answers = [500, 429, 201], sent = [];
  await page.route('https://saley.mrsoftware.dk/api/enquiries', async route => {
    const headers = { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type, X-Requested-With' };
    if (route.request().method() !== 'POST') return route.fulfill({ status: 200, json: { supportsOtherProduct: true }, headers });
    sent.push(route.request().postDataJSON().requestId);
    const status = answers.shift();
    return route.fulfill({ status, json: status === 201 ? { received: true, reference: 'MR-TEST-1' } : { error: 'Refused' }, headers });
  });
  await page.goto(origin + '/contact/?product=roady');
  await press(page, 'Accept');
  for (const [name, value] of Object.entries(visitor)) await page.locator(`#enquiry [name="${name}"]`).fill(value);
  const send = page.locator('#enquiry button[type="submit"]');
  for (const text of [/could not confirm/, /Too many messages/]) {
    await send.click();
    await expect(page.locator('#enquiry-status')).toHaveText(text);
    expect(await told(page)).toEqual(started);
  }
  await send.click();
  await expect(page.locator('#enquiry-done')).toBeVisible();
  // The form is put away, so the same enquiry cannot be sent again.
  await expect(send).toBeHidden();
  expect(new Set(sent).size).toBe(1);
  expect(sent).toHaveLength(3);
  const calls = await told(page);
  expect(calls).toEqual([...started, form]);
  for (const secret of [...Object.values(visitor), 'Roady', 'MR-TEST-1']) expect(JSON.stringify(calls)).not.toContain(secret);
});

test('OpenAI pixel: switched off again, an Allow that named OpenAI loads nothing of its, and the no still counts', async ({ page, browser }) => {
  const { openAi } = await watch(page);
  await before(page, key, 'allow');
  await page.goto(servers.off.origin + '/');
  await expect(banner(page)).toBeVisible();
  await expect(banner(page)).not.toContainText('OpenAI');
  await press(page, 'Accept');
  await sendForm(page);
  await page.waitForLoadState('networkidle');
  expect(await told(page)).toBeNull();
  expect(await kept(page)).toEqual([[keyWithout], []]);

  const other = await browser.newPage();
  const second = await watch(other);
  await before(other, key, 'necessary');
  await other.goto(servers.off.origin + '/');
  await other.waitForLoadState('networkidle');
  await expect(banner(other)).toBeHidden();
  await other.close();
  expect([...openAi, ...second.openAi]).toEqual([]);
});
