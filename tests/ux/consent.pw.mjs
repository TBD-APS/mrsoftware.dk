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
const openAiPixel = 'https://bzrcdn.openai.com/sdk/oaiq.min.js';
const tags = [openAiPixel, pixel, container];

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

// Records every request that leaves the site and every blocked resource. The loaders are answered
// here with a stand-in, so the test never talks to Meta, OpenAI or Google and still sees what the real ones would be sent.
async function watch(page, { containerBody = 'window.gtmStandIn = true;' } = {}) {
  const external = [];
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (/Content Security Policy/i.test(message.text())) errors.push(message.text()); });
  page.on('request', request => { if (new URL(request.url()).origin !== origin) external.push(request.url()); });
  await page.route('https://connect.facebook.net/**', route => route.fulfill({ contentType: 'text/javascript', body: 'window.fbeventsStandIn = true;' }));
  await page.route('https://www.googletagmanager.com/**', route => route.fulfill({ contentType: 'text/javascript', body: containerBody }));
  await page.route('https://bzrcdn.openai.com/**', route => route.fulfill({ contentType: 'text/javascript', body: 'window.oaiqStandIn = true;' }));
  await page.route('https://www.facebook.com/**', route => route.fulfill({ status: 204 }));
  await page.addInitScript(() => {
    window.cspViolations = [];
    document.addEventListener('securitypolicyviolation', event => window.cspViolations.push(event.blockedURI + ' ' + event.violatedDirective));
  });
  return { external, errors };
}
// What the container is told before it starts: the ad consents follow the answer about ads and analytics_storage the
// answer about statistics, no details about the visitor, and LinkedIn's click reports off.
const both = ['statistics', 'marketing'];
const tagConsent = purposes => {
  const ads = purposes.includes('marketing') ? 'granted' : 'denied';
  return { ad_storage: ads, ad_user_data: ads, ad_personalization: ads, analytics_storage: purposes.includes('statistics') ? 'granted' : 'denied' };
};
const start = purposes => [['consent', 'default', tagConsent(purposes)], ['set', 'user_data', {}], 'gtm.js'];
const started = start(both);
const dataLayer = page => page.evaluate(() => window.dataLayer?.map(entry => entry.event ?? [...entry]) ?? null);
const queue = page => page.evaluate(() => window.fbq?.queue.map(call => [...call]) ?? null);
// What the OpenAI pixel is told: the yes first, then to start. Starting it reports the page, so no page view is added.
const openAi = page => page.evaluate(() => window.oaiq?.q.map(call => [...call]) ?? null);
const openAiStarted = [['consent', true], ['init', { pixelId: '6ZwSr3U4EYjiJ3xtDvBmAv' }]];

for (const [locale, path, labels] of [
  ['en', '/', { allow: 'Accept', necessary: 'Only necessary', settings: 'Cookie settings', more: 'Read about cookies' }],
  ['da', '/da/', { allow: 'Accepter', necessary: 'Kun nødvendige', settings: 'Cookie-indstillinger', more: 'Læs om cookies' }],
]) {
  test(`consent: the ${locale} site sends nothing to Meta, LinkedIn, Google or OpenAI until Allow`, async ({ page }) => {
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
    expect(await openAi(page)).toBeNull();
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
    expect(await openAi(page)).toEqual(openAiStarted);
    expect(await dataLayer(page)).toEqual(started);
    expect(await page.evaluate(() => window.ORIBILI)).toEqual({ scriptInitialized: true });
    // The request starts before the loaded script runs, so wait for it to run.
    await expect.poll(() => page.evaluate(() => window.gtmStandIn)).toBe(true);
    await expect.poll(() => page.evaluate(() => window.fbeventsStandIn)).toBe(true);
    await expect.poll(() => page.evaluate(() => window.oaiqStandIn)).toBe(true);

    // The next page loads the pixel straight away, without asking again.
    external.length = 0;
    await page.goto(origin + path + 'privacy-policy/');
    await expect(banner).toBeHidden();
    await expect.poll(() => external.toSorted()).toEqual(tags);
    expect(await queue(page)).toEqual([['set', 'autoConfig', false, '1581741323220105'], ['init', '1581741323220105'], ['track', 'PageView']]);
    expect(await openAi(page)).toEqual(openAiStarted);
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
      { name: '__obref', value: 'h', url: origin },
      { name: '__oppref', value: 'i', url: origin },
      { name: '__oppcref', value: 'j', url: origin },
      { name: '__oaiq_consent', value: 'true', url: origin },
      { name: '_ga', value: 'f', url: origin },
      { name: '_ga_ABC123', value: 'g', url: origin },
      { name: 'kept', value: '1', url: origin },
    ]);
    await page.evaluate(() => { for (const name of ['li_adsId', '_gcl_ls', 'lastExternalReferrer', 'lastExternalReferrerTime', 'oaiq_consent']) localStorage.setItem(name, 'c'); sessionStorage.setItem('oaiq_cs:6ZwSr3U4EYjiJ3xtDvBmAv', 'g'); });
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
    expect(await openAi(page)).toBeNull();
    expect(await dataLayer(page)).toBeNull();
    expect((await page.context().cookies()).map(cookie => cookie.name)).toEqual(['kept']);
    expect(await page.evaluate(() => [Object.keys(localStorage), Object.keys(sessionStorage)])).toEqual([['mr-software-consent-7'], []]);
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
    const measure = nodes => nodes.map(node => {
      const { width, height, bottom } = node.getBoundingClientRect();
      return { width: Math.round(width), height: Math.round(height), inView: bottom <= innerHeight, whole: node.scrollWidth <= node.clientWidth };
    });
    const buttons = await banner.locator('.button').evaluateAll(measure);
    expect(buttons, locale).toHaveLength(2);
    expect(buttons[0], locale).toEqual(buttons[1]);
    expect(buttons[0], locale).toMatchObject({ inView: true, whole: true });
    // The way to the two separate choices is in view too, and pressing it brings both boxes into view over the answers.
    const choose = banner.locator('[data-consent="choose"]');
    expect((await choose.evaluateAll(measure))[0], locale).toMatchObject({ inView: true, whole: true });
    expect((await choose.boundingBox()).height, locale).toBeGreaterThanOrEqual(44);
    await choose.click();
    const answers = await banner.locator('div').boundingBox();
    for (const box of await banner.getByRole('checkbox').all()) {
      await expect(box, locale).not.toBeChecked();
      const label = await box.locator('xpath=..').boundingBox();
      expect(label.y, locale).toBeGreaterThanOrEqual((await banner.boundingBox()).y);
      expect(label.y + label.height, locale).toBeLessThanOrEqual(answers.y + 1);
    }
    expect((await banner.locator('.button').evaluateAll(measure)).every(button => button.inView && button.whole), locale).toBe(true);
  }
});

// A container that tries what the real tags could: Google Analytics' report, the LinkedIn tag's script and page view,
// Google Ads' report, and the OpenAI pixel's report and setting. Each try that the browser lets through reaches a stand-in here, so nothing leaves the machine.
const tries = { analytics: 'https://region1.google-analytics.com/g/collect', analyticsHost: 'https://analytics.google.com/g/collect', linkedIn: 'https://px.ads.linkedin.com/collect', googleAds: 'https://googleads.g.doubleclick.net/pagead/viewthroughconversion/1/', openAi: 'https://bzr.openai.com/v1/sdk/events' };
// Where the OpenAI pixel asks whether to look for the visitor's details on the page. No answer opens it.
const openAiSetting = 'https://bzrcdn.openai.com/pixel-config/v1/6ZwSr3U4EYjiJ3xtDvBmAv.json';
const tryingContainer = `window.gtmStandIn = true; window.reached = {};
  const tryFetch = (name, url) => fetch(url, { method: 'POST', mode: 'no-cors' }).then(() => { window.reached[name] = true; }, () => { window.reached[name] = false; });
  window.tried = Promise.all([
    tryFetch('analytics', ${JSON.stringify(tries.analytics)}), tryFetch('analyticsHost', ${JSON.stringify(tries.analyticsHost)}), tryFetch('googleAds', ${JSON.stringify(tries.googleAds)}),
    tryFetch('openAi', ${JSON.stringify(tries.openAi)}), tryFetch('openAiSetting', ${JSON.stringify(openAiSetting)}),
    new Promise(done => { const image = new Image(); image.onload = () => { window.reached.linkedIn = true; done(); }; image.onerror = () => { window.reached.linkedIn = false; done(); }; image.src = ${JSON.stringify(tries.linkedIn)}; }),
    new Promise(done => { const tag = document.createElement('script'); tag.onload = () => { window.reached.linkedInTag = true; done(); }; tag.onerror = () => { window.reached.linkedInTag = false; done(); }; tag.src = 'https://snap.licdn.com/li.lms-analytics/insight.min.js'; document.head.append(tag); }),
  ]);`;
async function watchTries(page) {
  const seen = await watch(page, { containerBody: tryingContainer });
  const pixel = 'R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
  // What got past the browser. A request the page's policy stops is still announced by the browser, but never sent.
  const sent = [];
  const answer = reply => route => { sent.push(route.request().url()); return route.fulfill(reply); };
  for (const host of ['https://*.google-analytics.com/**', 'https://analytics.google.com/**', 'https://googleads.g.doubleclick.net/**', 'https://bzr.openai.com/**']) await page.route(host, answer({ status: 204 }));
  await page.route('https://px.ads.linkedin.com/**', answer({ contentType: 'image/gif', body: Buffer.from(pixel, 'base64') }));
  await page.route('https://snap.licdn.com/**', answer({ contentType: 'text/javascript', body: '' }));
  return { ...seen, sent };
}
const reached = async page => { await page.evaluate(() => window.tried); return page.evaluate(() => window.reached); };

for (const [locale, path, labels] of [
  ['en', '/', { choose: 'Choose yourself', selected: 'Accept selected', statistics: 'Statistics', ads: 'Ads', allow: 'Accept', necessary: 'Only necessary', settings: 'Cookie settings' }],
  ['da', '/da/', { choose: 'Vælg selv', selected: 'Accepter valgte', statistics: 'Statistik', ads: 'Annoncer', allow: 'Accepter', necessary: 'Kun nødvendige', settings: 'Cookie-indstillinger' }],
]) {
  test(`consent: on the ${locale} site statistics can be accepted without ads, and then no ad tag loads or reports`, async ({ page }) => {
    const { external, sent } = await watchTries(page);
    await page.goto(origin + path);
    const banner = page.getByRole('dialog', { name: 'Cookies' });
    // The two boxes are away until the visitor asks for them, and nothing is ticked for them.
    await expect(banner.getByRole('checkbox')).toHaveCount(0);
    const choose = banner.getByRole('button', { name: labels.choose, exact: true });
    await expect(choose).toHaveAttribute('aria-expanded', 'false');
    await choose.click();
    await expect(choose).toHaveAttribute('aria-expanded', 'true');
    const statistics = banner.getByRole('checkbox', { name: new RegExp('^' + labels.statistics + '\\.') });
    const ads = banner.getByRole('checkbox', { name: new RegExp('^' + labels.ads + '\\.') });
    await expect(statistics).not.toBeChecked();
    await expect(ads).not.toBeChecked();
    // The first answer now accepts the ticked boxes only, and still looks like the refusal next to it.
    await expect(banner.getByRole('button', { name: labels.allow, exact: true })).toHaveCount(0);
    const selected = banner.getByRole('button', { name: labels.selected, exact: true });
    const [a, b] = [await selected.boundingBox(), await banner.getByRole('button', { name: labels.necessary, exact: true }).boundingBox()];
    expect([Math.round(a.width), Math.round(a.height)]).toEqual([Math.round(b.width), Math.round(b.height)]);
    expect(await banner.evaluate(node => node.scrollHeight <= node.clientHeight)).toBe(true);
    expect(external).toEqual([]);
    await statistics.check();
    await selected.click();
    await expect(banner).toBeHidden();

    // Only the container loads, told that statistics are accepted and ads are not. The pixel never loads.
    expect(await page.evaluate(() => localStorage.getItem('mr-software-consent-7'))).toBe('statistics');
    await expect.poll(() => page.evaluate(() => window.gtmStandIn)).toBe(true);
    expect(await queue(page)).toBeNull();
    expect(await openAi(page)).toBeNull();
    expect(await dataLayer(page)).toEqual(start(['statistics']));
    // Whatever the container holds, the page lets Google Analytics report and closes the ad tags' hosts.
    expect(await reached(page)).toEqual({ analytics: true, analyticsHost: true, googleAds: false, openAi: false, openAiSetting: false, linkedIn: false, linkedInTag: false });
    expect(sent.toSorted()).toEqual([tries.analytics, tries.analyticsHost].toSorted());
    expect(external.some(url => url.startsWith('https://connect.facebook.net/') || url === openAiPixel)).toBe(false);
    // A sent form is told to no ad company, and the container gets no event for its Google Ads tag.
    await page.evaluate(() => document.dispatchEvent(new CustomEvent('enquiry-sent', { detail: 'Shippy' })));
    expect(await dataLayer(page)).toEqual(start(['statistics']));
    expect(await page.evaluate(() => window.lintrk.q)).toEqual([]);

    // The next page loads the same and asks nothing. Cookie settings shows the choice as it stands.
    external.length = 0;
    await page.goto(origin + path + 'products/shippy/');
    await expect(banner).toBeHidden();
    await expect.poll(() => page.evaluate(() => window.gtmStandIn)).toBe(true);
    expect(await queue(page)).toBeNull();
    expect(await reached(page)).toEqual({ analytics: true, analyticsHost: true, googleAds: false, openAi: false, openAiSetting: false, linkedIn: false, linkedInTag: false });
    await page.context().addCookies([
      { name: '_ga', value: 'a', url: origin }, { name: '_ga_ABC123', value: 'b', url: origin }, { name: 'kept', value: '1', url: origin },
    ]);
    await page.getByRole('button', { name: labels.settings, exact: true }).click();
    await expect(statistics).toBeChecked();
    await expect(ads).not.toBeChecked();
    // Accepting ads as well starts the page again, now with both and without the narrower policy.
    await ads.check();
    await Promise.all([page.waitForEvent('load'), selected.click()]);
    expect(await page.evaluate(() => localStorage.getItem('mr-software-consent-7'))).toBe('allow');
    await expect.poll(() => queue(page)).toEqual([['set', 'autoConfig', false, '1581741323220105'], ['init', '1581741323220105'], ['track', 'PageView'], ['track', 'ViewContent', { content_name: 'Shippy' }]]);
    expect(await dataLayer(page)).toEqual(started);
    expect(await reached(page)).toEqual({ analytics: true, analyticsHost: true, googleAds: true, openAi: true, openAiSetting: false, linkedIn: true, linkedInTag: true });
    expect(await page.locator('meta[http-equiv="Content-Security-Policy"]').count()).toBe(0);

    // Taking statistics away again removes its cookies only, and the page starts again with ads alone.
    await page.getByRole('button', { name: labels.settings, exact: true }).click();
    await choose.click();
    await expect(statistics).toBeChecked();
    await expect(ads).toBeChecked();
    await statistics.uncheck();
    await Promise.all([page.waitForEvent('load'), selected.click()]);
    expect(await page.evaluate(() => localStorage.getItem('mr-software-consent-7'))).toBe('marketing');
    expect((await page.context().cookies()).map(cookie => cookie.name)).toEqual(['kept']);
    await expect.poll(() => page.evaluate(() => window.gtmStandIn)).toBe(true);
    expect(await dataLayer(page)).toEqual(start(['marketing']));
    expect(await reached(page)).toEqual({ analytics: false, analyticsHost: false, googleAds: true, openAi: true, openAiSetting: false, linkedIn: true, linkedInTag: true });
  });
}

test('consent: ads can be accepted without statistics, and then Google Analytics cannot report', async ({ page }) => {
  const { external, sent } = await watchTries(page);
  await page.goto(origin + '/');
  const banner = page.getByRole('dialog', { name: 'Cookies' });
  await banner.getByRole('button', { name: 'Choose yourself', exact: true }).click();
  await banner.getByRole('checkbox', { name: /^Ads\./ }).check();
  await banner.getByRole('button', { name: 'Accept selected', exact: true }).click();
  expect(await page.evaluate(() => localStorage.getItem('mr-software-consent-7'))).toBe('marketing');
  await expect.poll(() => queue(page)).toEqual([['set', 'autoConfig', false, '1581741323220105'], ['init', '1581741323220105'], ['track', 'PageView']]);
  expect(await dataLayer(page)).toEqual(start(['marketing']));
  expect(await reached(page)).toEqual({ analytics: false, analyticsHost: false, googleAds: true, openAi: true, openAiSetting: false, linkedIn: true, linkedInTag: true });
  expect(sent.some(url => /google-analytics\.com|analytics\.google\.com/.test(url))).toBe(false);
  expect(sent.toSorted()).toEqual([tries.googleAds, tries.linkedIn, tries.openAi, 'https://snap.licdn.com/li.lms-analytics/insight.min.js'].toSorted());
  // A sent form is told to the ad companies as before.
  await page.evaluate(() => document.dispatchEvent(new CustomEvent('enquiry-sent', { detail: 'Shippy' })));
  expect((await dataLayer(page)).at(-1)).toBe('demo_enquiry_submitted');
  expect(await openAi(page)).toEqual([...openAiStarted, ['measure', 'lead_created', { type: 'customer_action' }]]);
  // Withdrawing removes the ad tags' cookies and leaves the rest, and the page starts again with nothing.
  await page.context().addCookies([{ name: '_fbp', value: 'fb.1.1.1', url: origin }, { name: '_gcl_au', value: 'd', url: origin }, { name: 'kept', value: '1', url: origin }]);
  external.length = 0;
  await page.getByRole('button', { name: 'Cookie settings', exact: true }).click();
  await expect(banner.getByRole('checkbox', { name: /^Ads\./ })).toBeChecked();
  await Promise.all([page.waitForEvent('load'), banner.getByRole('button', { name: 'Only necessary', exact: true }).click()]);
  expect(await page.evaluate(() => localStorage.getItem('mr-software-consent-7'))).toBe('necessary');
  expect((await page.context().cookies()).map(cookie => cookie.name)).toEqual(['kept']);
  expect(await queue(page)).toBeNull();
  expect(await dataLayer(page)).toBeNull();
  expect(external).toEqual([]);
});

test('consent: accepting the selection with nothing ticked is a no, and pressing Choose yourself again puts the first answer back', async ({ page }) => {
  const { external, errors } = await watch(page);
  await page.goto(origin + '/');
  const banner = page.getByRole('dialog', { name: 'Cookies' });
  const choose = banner.getByRole('button', { name: 'Choose yourself', exact: true });
  await choose.click();
  await choose.click();
  await expect(banner.getByRole('checkbox')).toHaveCount(0);
  await expect(banner.getByRole('button', { name: 'Accept', exact: true })).toBeVisible();
  await choose.click();
  await banner.getByRole('button', { name: 'Accept selected', exact: true }).click();
  await expect(banner).toBeHidden();
  expect(await page.evaluate(() => localStorage.getItem('mr-software-consent-7'))).toBe('necessary');
  await page.reload();
  await expect(banner).toBeHidden();
  expect(await queue(page)).toBeNull();
  expect(external).toEqual([]);
  expect(errors).toEqual([]);
});

// Earlier banners stored their answer under other names: the first asked about Meta only, the second about page views
// only, the third not about the contact form, the fourth said that only Meta hears about it, the fifth named no statistics,
// and the sixth did not name OpenAI.
const olderKeys = ['mr-software-consent', 'mr-software-consent-2', 'mr-software-consent-3', 'mr-software-consent-4', 'mr-software-consent-5', 'mr-software-consent-6'];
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
      localStorage.setItem('mr-software-consent-7', 'allow');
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
  expect(await openAi(page)).toEqual([...openAiStarted, ['consent', false]]);
  // Nor is a sent form: nothing is handed to a pixel that is switched off.
  await page.evaluate(() => document.dispatchEvent(new CustomEvent('enquiry-sent', { detail: 'Shippy' })));
  expect(await openAi(page)).toEqual([...openAiStarted, ['consent', false]]);
  await settings.click();
  await banner.getByRole('button', { name: 'Accept', exact: true }).click();
  await button.click();
  expect(await events(page)).toEqual([['consent', 'revoke'], ['consent', 'grant'], ['track', 'Contact']]);
  expect(await openAi(page)).toEqual([...openAiStarted, ['consent', false], ['consent', true]]);
  expect(errors).toEqual([]);
});

test('consent: in a browser that refuses storage, accepting ads after statistics alone starts the page again', async ({ page }) => {
  const { sent } = await watchTries(page);
  await page.addInitScript(() => {
    for (const name of ['getItem', 'setItem']) Storage.prototype[name] = () => { throw new DOMException('Refused', 'SecurityError'); };
  });
  await page.goto(origin + '/');
  const banner = page.getByRole('dialog', { name: 'Cookies' });
  await banner.getByRole('button', { name: 'Choose yourself', exact: true }).click();
  await banner.getByRole('checkbox', { name: /^Statistics\./ }).check();
  await banner.getByRole('button', { name: 'Accept selected', exact: true }).click();
  expect(await reached(page)).toEqual({ analytics: true, analyticsHost: true, googleAds: false, openAi: false, openAiSetting: false, linkedIn: false, linkedInTag: false });
  // This page closed the ad tags' hosts and cannot open them again. It starts again instead of leaving the pixel
  // blocked behind an answer that says yes. The browser kept nothing, so the new page asks.
  await page.getByRole('button', { name: 'Cookie settings', exact: true }).click();
  await Promise.all([page.waitForEvent('load'), banner.getByRole('button', { name: 'Accept', exact: true }).click()]);
  await expect(banner).toBeVisible();
  expect(await queue(page)).toBeNull();
  expect(await dataLayer(page)).toBeNull();
  await banner.getByRole('button', { name: 'Accept', exact: true }).click();
  expect(await reached(page)).toEqual({ analytics: true, analyticsHost: true, googleAds: true, openAi: true, openAiSetting: false, linkedIn: true, linkedInTag: true });
  expect(sent.some(url => url.startsWith('https://px.ads.linkedin.com/'))).toBe(true);
});

test('consent: a browser that can only read an old yes to statistics switches it off and starts no ad tag behind the closed hosts', async ({ page }) => {
  const { sent } = await watchTries(page);
  // An earlier visit stored statistics alone; now storage only reads, so neither a new answer nor a removal sticks.
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.setItem('mr-software-consent-7', 'statistics');
      sessionStorage.setItem('seeded', '1');
    }
    for (const name of ['setItem', 'removeItem']) Storage.prototype[name] = () => { throw new DOMException('Read-only', 'SecurityError'); };
  });
  await page.goto(origin + '/');
  expect(await reached(page)).toEqual({ analytics: true, analyticsHost: true, googleAds: false, openAi: false, openAiSetting: false, linkedIn: false, linkedInTag: false });
  await page.context().addCookies([{ name: '_ga', value: 'a', url: origin }]);
  let reloaded = false;
  page.on('load', () => { reloaded = true; });
  const banner = page.getByRole('dialog', { name: 'Cookies' });
  await page.getByRole('button', { name: 'Cookie settings', exact: true }).click();
  await banner.getByRole('checkbox', { name: /^Statistics\./ }).uncheck();
  await banner.getByRole('checkbox', { name: /^Ads\./ }).check();
  sent.length = 0;
  await banner.getByRole('button', { name: 'Accept selected', exact: true }).click();
  // The page stays, because a new page would read the old answer and start Google Analytics again. Statistics are
  // switched off here. This page closed the ad tags' hosts, so no pixel is started and nothing says that ads run.
  await expect.poll(async () => (await dataLayer(page)).at(-1)).toEqual(['consent', 'update', tagConsent([])]);
  await page.waitForLoadState('networkidle');
  expect(reloaded).toBe(false);
  expect(await queue(page)).toBeNull();
  expect(await page.context().cookies()).toEqual([]);
  await page.evaluate(() => document.dispatchEvent(new CustomEvent('enquiry-sent', { detail: 'Shippy' })));
  expect((await dataLayer(page)).at(-1)).toEqual(['consent', 'update', tagConsent([])]);
  expect(sent).toEqual([]);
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
      localStorage.setItem('mr-software-consent-7', 'allow');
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
      localStorage.setItem('mr-software-consent-7', 'allow');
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
  expect(await dataLayer(page)).toEqual([...started, ['consent', 'update', tagConsent([])]]);
  await page.waitForLoadState('networkidle');
  expect(reloaded).toBe(false);
  expect(await page.context().cookies()).toEqual([]);
  expect(external).toEqual([]);
  // Allowing again on the same page switches the same pixel back on.
  await page.getByRole('button', { name: 'Cookie settings', exact: true }).click();
  await page.getByRole('dialog', { name: 'Cookies' }).getByRole('button', { name: 'Accept', exact: true }).click();
  await expect.poll(() => queue(page)).toEqual([['set', 'autoConfig', false, '1581741323220105'], ['init', '1581741323220105'], ['track', 'PageView'], ['consent', 'revoke'], ['consent', 'grant']]);
  expect((await dataLayer(page)).at(-1)).toEqual(['consent', 'update', tagConsent(both)]);
  expect(reloaded).toBe(false);
  expect(errors).toEqual([]);
});
