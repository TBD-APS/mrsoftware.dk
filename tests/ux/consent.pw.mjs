import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { createAzurePublicOrigin } from '../../tools/azure-public-origin.mjs';
import { packageAzurePublic } from '../../tools/package-azure-public.mjs';
import { localeHome, publicLocales } from '../../tools/azure-locales.mjs';

const pixel = 'https://connect.facebook.net/en_US/fbevents.js';
const container = 'https://www.googletagmanager.com/gtm.js?id=GTM-NXM5QX56';
const tags = [pixel, container];

let server, origin, temp;
test.beforeAll(async () => {
  temp = await mkdtemp(join(tmpdir(), 'public-consent-'));
  await packageAzurePublic(join(temp, 'bundle'), undefined, { profile: 'minimum' });
  server = createAzurePublicOrigin(join(temp, 'bundle'), { profile: 'minimum' });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  origin = 'http://127.0.0.1:' + server.address().port;
});
test.afterAll(async () => {
  if (server) await new Promise(resolve => { server.close(resolve); server.closeAllConnections(); });
  await rm(temp, { recursive: true, force: true });
});

// Records every request that leaves the site and every blocked resource. Both loaders are answered
// here with a stand-in, so the test never talks to Meta or Google and still sees what the real ones would be sent.
async function watch(page) {
  const external = [];
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (/Content Security Policy/i.test(message.text())) errors.push(message.text()); });
  page.on('request', request => { if (new URL(request.url()).origin !== origin) external.push(request.url()); });
  await page.route('https://connect.facebook.net/**', route => route.fulfill({ contentType: 'text/javascript', body: 'window.fbeventsStandIn = true;' }));
  await page.route('https://www.googletagmanager.com/**', route => route.fulfill({ contentType: 'text/javascript', body: 'window.gtmStandIn = true;' }));
  await page.route('https://www.facebook.com/**', route => route.fulfill({ status: 204 }));
  await page.addInitScript(() => {
    window.cspViolations = [];
    document.addEventListener('securitypolicyviolation', event => window.cspViolations.push(event.blockedURI + ' ' + event.violatedDirective));
  });
  return { external, errors };
}
// What the container is told before it starts: ads and statistics allowed, no details about the visitor, and
// LinkedIn's click reports off.
const tagConsent = value => ({ ad_storage: value, ad_user_data: value, ad_personalization: value, analytics_storage: value });
const started = [['consent', 'default', tagConsent('granted')], ['set', 'user_data', {}], 'gtm.js'];
const dataLayer = page => page.evaluate(() => window.dataLayer?.map(entry => entry.event ?? [...entry]) ?? null);
const queue = page => page.evaluate(() => window.fbq?.queue.map(call => [...call]) ?? null);

for (const [locale, path, labels] of [
  ['en', '/', { allow: 'Accept', necessary: 'Only necessary', settings: 'Cookie settings', more: 'Read about cookies' }],
  ['da', '/da/', { allow: 'Accepter', necessary: 'Kun nødvendige', settings: 'Cookie-indstillinger', more: 'Læs om cookies' }],
]) {
  test(`consent: the ${locale} site sends nothing to Meta, LinkedIn or Google until Allow`, async ({ page }) => {
    const { external, errors } = await watch(page);
    await page.goto(origin + path);
    const banner = page.getByRole('dialog', { name: 'Cookies' });
    await expect(banner).toBeVisible();
    await expect(banner.getByRole('link', { name: labels.more })).toHaveAttribute('href', path + 'privacy-policy/#cookies');
    // Both answers are buttons of the same size and look; refusing is as easy as accepting.
    const allow = banner.getByRole('button', { name: labels.allow, exact: true });
    const necessary = banner.getByRole('button', { name: labels.necessary, exact: true });
    const [a, b] = [await allow.boundingBox(), await necessary.boundingBox()];
    expect(Math.round(a.height)).toBe(Math.round(b.height));
    expect(Math.round(a.width)).toBe(Math.round(b.width));
    expect(a.height).toBeGreaterThanOrEqual(44);
    expect(await allow.getAttribute('class')).toBe(await necessary.getAttribute('class'));
    const look = button => button.evaluate(node => {
      const style = getComputedStyle(node);
      return ['color', 'backgroundColor', 'backgroundImage', 'backgroundSize', 'borderColor', 'boxShadow', 'opacity', 'fontSize', 'fontWeight'].map(name => style[name]);
    });
    expect(await look(allow)).toEqual(await look(necessary));
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    // The question stands in the middle of the screen, all of it in view, and the page behind it waits for the answer.
    const box = await banner.boundingBox();
    const screen = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
    expect(Math.abs(box.x + box.width / 2 - screen.width / 2)).toBeLessThanOrEqual(8);
    expect(Math.abs(box.y + box.height / 2 - screen.height / 2)).toBeLessThanOrEqual(8);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(await banner.evaluate(node => node.scrollHeight <= node.clientHeight)).toBe(true);
    expect(await banner.evaluate(node => node.matches(':modal'))).toBe(true);
    await expect(banner.getByRole('heading')).toBeFocused();
    expect(await queue(page)).toBeNull();

    await necessary.click();
    await expect(banner).toBeHidden();
    await page.reload();
    await expect(banner).toBeHidden();
    await page.goto(origin + path + 'privacy-policy/');
    await expect(page.locator('#cookies h2')).toBeVisible();
    await expect(banner).toBeHidden();
    expect(await queue(page)).toBeNull();
    expect(await page.context().cookies()).toEqual([]);
    expect(external).toEqual([]);
    expect(errors).toEqual([]);
  });

  test(`consent: after Allow every ${locale} page loads the ad tags, and withdrawing stops it`, async ({ page }) => {
    const { external, errors } = await watch(page);
    await page.goto(origin + path);
    const banner = page.getByRole('dialog', { name: 'Cookies' });
    await banner.getByRole('button', { name: labels.allow, exact: true }).click();
    await expect(banner).toBeHidden();
    await expect.poll(() => external.toSorted()).toEqual(tags);
    expect(await queue(page)).toEqual([['set', 'autoConfig', false, '1581741323220105'], ['init', '1581741323220105'], ['track', 'PageView']]);
    expect(await dataLayer(page)).toEqual(started);
    expect(await page.evaluate(() => window.ORIBILI)).toEqual({ scriptInitialized: true });
    // The request starts before the loaded script runs, so wait for it to run.
    await expect.poll(() => page.evaluate(() => window.gtmStandIn)).toBe(true);
    await expect.poll(() => page.evaluate(() => window.fbeventsStandIn)).toBe(true);

    // The next page loads the pixel straight away, without asking again.
    external.length = 0;
    await page.goto(origin + path + 'privacy-policy/');
    await expect(banner).toBeHidden();
    await expect.poll(() => external.toSorted()).toEqual(tags);
    expect(await queue(page)).toEqual([['set', 'autoConfig', false, '1581741323220105'], ['init', '1581741323220105'], ['track', 'PageView']]);
    expect(await page.evaluate(() => window.cspViolations)).toEqual([]);

    // Withdrawing: the footer opens the same banner, Only necessary removes the pixel's cookies and the page starts again without it.
    await page.context().addCookies([
      { name: '_fbp', value: 'fb.1.1.1', url: origin },
      { name: '_fbc', value: 'fb.1.1.abc', url: origin },
      { name: 'li_fat_id', value: 'a', url: origin },
      { name: 'li_giant', value: 'b', url: origin },
      { name: 'li_adsId', value: 'c', url: origin },
      { name: '_gcl_au', value: 'd', url: origin },
      { name: '_gcl_aw', value: 'e', url: origin },
      { name: '_ga', value: 'f', url: origin },
      { name: '_ga_ABC123', value: 'g', url: origin },
      { name: 'kept', value: '1', url: origin },
    ]);
    await page.evaluate(() => { for (const name of ['li_adsId', '_gcl_ls', 'lastExternalReferrer', 'lastExternalReferrerTime']) localStorage.setItem(name, 'c'); });
    external.length = 0;
    const settings = page.getByRole('button', { name: labels.settings, exact: true });
    await settings.click();
    await expect(banner).toBeVisible();
    // No answer has the focus, so neither shows the colour of a focused button.
    await expect(banner.getByRole('heading')).toBeFocused();
    await Promise.all([
      page.waitForEvent('load'),
      banner.getByRole('button', { name: labels.necessary, exact: true }).click(),
    ]);
    await expect(banner).toBeHidden();
    expect(await queue(page)).toBeNull();
    expect(await dataLayer(page)).toBeNull();
    expect((await page.context().cookies()).map(cookie => cookie.name)).toEqual(['kept']);
    expect(await page.evaluate(() => Object.keys(localStorage))).toEqual(['mr-software-consent-6']);
    expect(external).toEqual([]);

    // Opening the settings and allowing again returns focus to the footer.
    await settings.click();
    await banner.getByRole('button', { name: labels.allow, exact: true }).click();
    await expect(settings).toBeFocused();
    await expect.poll(() => external.toSorted()).toEqual(tags);
    expect(errors).toEqual([]);
  });
}

test('consent: Escape is no answer, so nothing loads and the next page asks again', async ({ page }) => {
  const { external, errors } = await watch(page);
  await page.goto(origin + '/');
  const banner = page.getByRole('dialog', { name: 'Cookies' });
  await expect(banner).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(banner).toBeHidden();
  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual([]);
  // The privacy policy, which the question links to, stays readable: there only Cookie settings asks.
  await page.goto(origin + '/privacy-policy/');
  const settings = page.getByRole('button', { name: 'Cookie settings', exact: true });
  await expect(settings).toBeVisible();
  await expect(banner).toBeHidden();
  await settings.click();
  await expect(banner).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(settings).toBeFocused();
  await page.goto(origin + '/products/shippy/');
  await expect(banner).toBeVisible();
  expect(await queue(page)).toBeNull();
  expect(external).toEqual([]);
  expect(errors).toEqual([]);
});

test('consent: the question fits a small phone in every language', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  for (const locale of publicLocales) {
    await page.goto(origin + localeHome(locale));
    const banner = page.locator('#consent');
    await expect(banner).toBeVisible();
    const buttons = await banner.getByRole('button').evaluateAll(nodes => nodes.map(node => {
      const { width, height, bottom } = node.getBoundingClientRect();
      return { width: Math.round(width), height: Math.round(height), inView: bottom <= innerHeight, whole: node.scrollWidth <= node.clientWidth };
    }));
    expect(buttons, locale).toHaveLength(2);
    expect(buttons[0], locale).toEqual(buttons[1]);
    expect(buttons[0], locale).toMatchObject({ inView: true, whole: true });
  }
});

// Earlier banners stored their answer under other names: the first asked about Meta only, the second about page views
// only, the third not about the contact form, the fourth said that only Meta hears about it, and the fifth named no statistics.
const olderKeys = ['mr-software-consent', 'mr-software-consent-2', 'mr-software-consent-3', 'mr-software-consent-4', 'mr-software-consent-5'];
async function answeredBefore(page, name, value) {
  await page.addInitScript(([key, answer]) => {
    if (sessionStorage.getItem('seeded')) return;
    localStorage.setItem(key, answer);
    sessionStorage.setItem('seeded', '1');
  }, [name, value]);
}

for (const name of olderKeys) {
  test(`consent: an Allow stored as ${name} covered less, so the page asks again`, async ({ page }) => {
    const { external, errors } = await watch(page);
    await answeredBefore(page, name, 'allow');
    await page.goto(origin + '/');
    const banner = page.getByRole('dialog', { name: 'Cookies' });
    await expect(banner).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(external).toEqual([]);
    // Refusing now withdraws the old Allow too, so the cookie it left goes.
    await page.context().addCookies([{ name: '_fbp', value: 'fb.1.1.1', url: origin }]);
    await Promise.all([page.waitForEvent('load'), banner.getByRole('button', { name: 'Only necessary', exact: true }).click()]);
    await expect(banner).toBeHidden();
    expect(await page.context().cookies()).toEqual([]);
    expect(await page.evaluate(key => localStorage.getItem(key), name)).toBeNull();
    expect(external).toEqual([]);
    expect(errors).toEqual([]);
  });

  test(`consent: a no stored as ${name} still counts`, async ({ page }) => {
    const { external, errors } = await watch(page);
    await answeredBefore(page, name, 'necessary');
    await page.goto(origin + '/');
    await expect(page.getByRole('button', { name: 'Cookie settings', exact: true })).toBeVisible();
    await expect(page.getByRole('dialog', { name: 'Cookies' })).toBeHidden();
    await page.waitForLoadState('networkidle');
    expect(external).toEqual([]);
    expect(errors).toEqual([]);
  });
}

// What Meta is told after the page view. Clicks on email links are kept from opening a mail program.
const pageView = [['set', 'autoConfig', false, '1581741323220105'], ['init', '1581741323220105'], ['track', 'PageView']];
const events = async page => (await queue(page)).slice(pageView.length);
async function keepMailClosed(page) {
  await page.addInitScript(() => window.addEventListener('click', event => {
    if (event.target.closest('a[href^="mailto:"]')) event.preventDefault();
  }));
}

for (const [locale, home, allow] of [['en', '/', 'Accept'], ['da', '/da/', 'Accepter']]) {
  test(`consent: after Allow the ${locale} product pages report the product`, async ({ page }) => {
    const { external, errors } = await watch(page);
    await page.goto(origin + home + 'products/shippy/');
    // Before an answer, the page reports nothing.
    expect(await queue(page)).toBeNull();
    expect(external).toEqual([]);
    await page.getByRole('dialog', { name: 'Cookies' }).getByRole('button', { name: allow, exact: true }).click();
    expect(await queue(page)).toEqual([...pageView, ['track', 'ViewContent', { content_name: 'Shippy' }]]);
    for (const [id, name] of [['tradey', 'Tradey'], ['producey', 'Producey'], ['roady', 'Roady']]) {
      await page.goto(origin + home + 'products/' + id + '/');
      await expect.poll(() => queue(page)).toEqual([...pageView, ['track', 'ViewContent', { content_name: name }]]);
    }
    expect(await page.evaluate(() => window.cspViolations)).toEqual([]);
    expect(errors).toEqual([]);
  });

  test(`consent: the ${locale} front page reports a click to email us, and the privacy policy's addresses do not`, async ({ page }) => {
    const { errors } = await watch(page);
    await keepMailClosed(page);
    await page.goto(origin + home);
    const mail = page.locator('main [data-email] a');
    await expect(mail).toHaveCount(2);
    // Before an answer, the click reports nothing. Escape puts the question away without one.
    await page.keyboard.press('Escape');
    await mail.first().click();
    expect(await queue(page)).toBeNull();
    await page.locator('[data-consent="open"]').click();
    await page.getByRole('dialog', { name: 'Cookies' }).getByRole('button', { name: allow, exact: true }).click();
    for (const address of await mail.all()) await address.click();
    // Links and buttons that stay on the site report nothing.
    await page.locator('main a.button[href="#products"], main a.button[href$="#products"]').first().click();
    expect(await events(page)).toEqual([['track', 'Contact'], ['track', 'Contact']]);

    await page.goto(origin + home + 'privacy-policy/');
    const addresses = page.locator('main a[href^="mailto:"]');
    await expect(addresses.first()).toBeVisible();
    for (const address of await addresses.all()) await address.click();
    expect(await events(page)).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test('consent: a click to email us after withdrawing is not kept for a later Allow', async ({ page }) => {
  const { errors } = await watch(page);
  await keepMailClosed(page);
  // Storage only reads, so the page stays with the pixel switched off instead of starting again.
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.setItem('mr-software-consent-6', 'allow');
      sessionStorage.setItem('seeded', '1');
    }
    for (const name of ['setItem', 'removeItem']) Storage.prototype[name] = () => { throw new DOMException('Read-only', 'SecurityError'); };
  });
  await page.goto(origin + '/');
  const banner = page.getByRole('dialog', { name: 'Cookies' });
  const settings = page.getByRole('button', { name: 'Cookie settings', exact: true });
  const button = page.locator('main [data-email] a').first();
  await settings.click();
  await banner.getByRole('button', { name: 'Only necessary', exact: true }).click();
  await button.click();
  expect(await events(page)).toEqual([['consent', 'revoke']]);
  await settings.click();
  await banner.getByRole('button', { name: 'Accept', exact: true }).click();
  await button.click();
  expect(await events(page)).toEqual([['consent', 'revoke'], ['consent', 'grant'], ['track', 'Contact']]);
  expect(errors).toEqual([]);
});

test('consent: withdrawing works in a browser that refuses storage', async ({ page }) => {
  const { external, errors } = await watch(page);
  await page.addInitScript(() => {
    for (const name of ['getItem', 'setItem']) Storage.prototype[name] = () => { throw new DOMException('Refused', 'SecurityError'); };
  });
  await page.goto(origin + '/');
  const banner = page.getByRole('dialog', { name: 'Cookies' });
  await banner.getByRole('button', { name: 'Accept', exact: true }).click();
  await expect.poll(() => external.toSorted()).toEqual(tags);
  await page.context().addCookies([{ name: '_fbp', value: 'fb.1.1.1', url: origin }]);
  external.length = 0;
  await page.getByRole('button', { name: 'Cookie settings', exact: true }).click();
  // The browser forgot the Allow, but the loaded pixel is still withdrawn: its cookie goes and the page starts again.
  await Promise.all([page.waitForEvent('load'), banner.getByRole('button', { name: 'Only necessary', exact: true }).click()]);
  expect(await queue(page)).toBeNull();
  expect(await page.context().cookies()).toEqual([]);
  expect(external).toEqual([]);
  // Without storage nothing is remembered, so the banner asks again.
  await expect(banner).toBeVisible();
  expect(errors).toEqual([]);
});

test('consent: withdrawing sticks when the browser can read but not save the answer', async ({ page }) => {
  const { external, errors } = await watch(page);
  // An earlier visit stored Allow; now storage is full, so reading works and saving fails.
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.setItem('mr-software-consent-6', 'allow');
      sessionStorage.setItem('seeded', '1');
    }
    Storage.prototype.setItem = () => { throw new DOMException('Full', 'QuotaExceededError'); };
  });
  await page.goto(origin + '/');
  await expect.poll(() => external.toSorted()).toEqual(tags);
  external.length = 0;
  const banner = page.getByRole('dialog', { name: 'Cookies' });
  await page.getByRole('button', { name: 'Cookie settings', exact: true }).click();
  await Promise.all([page.waitForEvent('load'), banner.getByRole('button', { name: 'Only necessary', exact: true }).click()]);
  // The old Allow is gone with the new answer, so the reloaded page loads no pixel and asks again.
  await expect(banner).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(await queue(page)).toBeNull();
  expect(external).toEqual([]);
  expect(errors).toEqual([]);
});

test('consent: withdrawing switches the pixel off when the browser can only read the old answer', async ({ page }) => {
  const { external, errors } = await watch(page);
  // An earlier visit stored Allow; now storage only reads, so neither a new answer nor a removal sticks.
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.setItem('mr-software-consent-6', 'allow');
      sessionStorage.setItem('seeded', '1');
    }
    for (const name of ['setItem', 'removeItem']) Storage.prototype[name] = () => { throw new DOMException('Read-only', 'SecurityError'); };
  });
  await page.goto(origin + '/');
  await expect.poll(() => external.toSorted()).toEqual(tags);
  await page.context().addCookies([{ name: '_fbp', value: 'fb.1.1.1', url: origin }]);
  external.length = 0;
  let reloaded = false;
  page.on('load', () => { reloaded = true; });
  await page.getByRole('button', { name: 'Cookie settings', exact: true }).click();
  await page.getByRole('dialog', { name: 'Cookies' }).getByRole('button', { name: 'Only necessary', exact: true }).click();
  // The page stays, because a reload would read the old Allow and load the pixel again. Meta's and Google's own switches turn them off here.
  await expect.poll(() => queue(page)).toEqual([['set', 'autoConfig', false, '1581741323220105'], ['init', '1581741323220105'], ['track', 'PageView'], ['consent', 'revoke']]);
  expect(await dataLayer(page)).toEqual([...started, ['consent', 'update', tagConsent('denied')]]);
  await page.waitForLoadState('networkidle');
  expect(reloaded).toBe(false);
  expect(await page.context().cookies()).toEqual([]);
  expect(external).toEqual([]);
  // Allowing again on the same page switches the same pixel back on.
  await page.getByRole('button', { name: 'Cookie settings', exact: true }).click();
  await page.getByRole('dialog', { name: 'Cookies' }).getByRole('button', { name: 'Accept', exact: true }).click();
  await expect.poll(() => queue(page)).toEqual([['set', 'autoConfig', false, '1581741323220105'], ['init', '1581741323220105'], ['track', 'PageView'], ['consent', 'revoke'], ['consent', 'grant']]);
  expect((await dataLayer(page)).at(-1)).toEqual(['consent', 'update', tagConsent('granted')]);
  expect(reloaded).toBe(false);
  expect(errors).toEqual([]);
});
