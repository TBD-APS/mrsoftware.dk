import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { createAzurePublicOrigin } from '../../tools/azure-public-origin.mjs';
import { packageAzurePublic } from '../../tools/package-azure-public.mjs';

const pixel = 'https://connect.facebook.net/en_US/fbevents.js';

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

// Records every request that leaves the site and every blocked resource. Meta's loader is answered
// here with a stand-in, so the test never talks to Meta and still sees what the real one would be sent.
async function watch(page) {
  const external = [];
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (/Content Security Policy/i.test(message.text())) errors.push(message.text()); });
  page.on('request', request => { if (new URL(request.url()).origin !== origin) external.push(request.url()); });
  await page.route('https://connect.facebook.net/**', route => route.fulfill({ contentType: 'text/javascript', body: 'window.fbeventsStandIn = true;' }));
  await page.route('https://www.facebook.com/**', route => route.fulfill({ status: 204 }));
  await page.addInitScript(() => {
    window.cspViolations = [];
    document.addEventListener('securitypolicyviolation', event => window.cspViolations.push(event.blockedURI + ' ' + event.violatedDirective));
  });
  return { external, errors };
}
const queue = page => page.evaluate(() => window.fbq?.queue.map(call => [...call]) ?? null);

for (const [locale, path, labels] of [
  ['en', '/', { allow: 'Allow', necessary: 'Only necessary', settings: 'Cookie settings', more: 'Read more' }],
  ['da', '/da/', { allow: 'Tillad', necessary: 'Kun nødvendige', settings: 'Cookie-indstillinger', more: 'Læs mere' }],
]) {
  test(`consent: the ${locale} site sends nothing to Meta until Allow`, async ({ page }) => {
    const { external, errors } = await watch(page);
    await page.goto(origin + path);
    const banner = page.getByRole('region', { name: 'Cookies' });
    await expect(banner).toBeVisible();
    await expect(banner.getByRole('link', { name: labels.more })).toHaveAttribute('href', path + 'privacy-policy/#cookies');
    // Both answers are buttons of the same size and look; refusing is as easy as allowing.
    const allow = banner.getByRole('button', { name: labels.allow, exact: true });
    const necessary = banner.getByRole('button', { name: labels.necessary, exact: true });
    const [a, b] = [await allow.boundingBox(), await necessary.boundingBox()];
    expect(Math.round(a.height)).toBe(Math.round(b.height));
    expect(a.height).toBeGreaterThanOrEqual(24);
    expect(await allow.getAttribute('class')).toBe(await necessary.getAttribute('class'));
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    // The banner sits at the bottom of the first screen, stays compact, and the page's heading stays readable above it.
    const box = await banner.boundingBox();
    const heading = await page.locator('h1').boundingBox();
    expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize().height + 1);
    expect(box.height).toBeLessThanOrEqual(page.viewportSize().height * 0.35);
    expect(heading.y + heading.height).toBeLessThanOrEqual(box.y);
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

  test(`consent: after Allow every ${locale} page sends one PageView, and withdrawing stops it`, async ({ page }) => {
    const { external, errors } = await watch(page);
    await page.goto(origin + path);
    const banner = page.getByRole('region', { name: 'Cookies' });
    await banner.getByRole('button', { name: labels.allow, exact: true }).click();
    await expect(banner).toBeHidden();
    await expect.poll(() => external).toEqual([pixel]);
    expect(await queue(page)).toEqual([['set', 'autoConfig', false, '1581741323220105'], ['init', '1581741323220105'], ['track', 'PageView']]);
    // The request starts before the loaded script runs, so wait for it to run.
    await expect.poll(() => page.evaluate(() => window.fbeventsStandIn)).toBe(true);

    // The next page loads the pixel straight away, without asking again.
    external.length = 0;
    await page.goto(origin + path + 'privacy-policy/');
    await expect(banner).toBeHidden();
    await expect.poll(() => external).toEqual([pixel]);
    expect(await queue(page)).toEqual([['set', 'autoConfig', false, '1581741323220105'], ['init', '1581741323220105'], ['track', 'PageView']]);
    expect(await page.evaluate(() => window.cspViolations)).toEqual([]);

    // Withdrawing: the footer opens the same banner, Only necessary removes the pixel's cookies and the page starts again without it.
    await page.context().addCookies([
      { name: '_fbp', value: 'fb.1.1.1', url: origin },
      { name: '_fbc', value: 'fb.1.1.abc', url: origin },
      { name: 'kept', value: '1', url: origin },
    ]);
    external.length = 0;
    const settings = page.getByRole('button', { name: labels.settings, exact: true });
    await settings.click();
    await expect(banner).toBeVisible();
    await expect(banner.getByRole('button', { name: labels.allow, exact: true })).toBeFocused();
    await Promise.all([
      page.waitForEvent('load'),
      banner.getByRole('button', { name: labels.necessary, exact: true }).click(),
    ]);
    await expect(banner).toBeHidden();
    expect(await queue(page)).toBeNull();
    expect((await page.context().cookies()).map(cookie => cookie.name)).toEqual(['kept']);
    expect(external).toEqual([]);

    // Opening the settings and allowing again returns focus to the footer.
    await settings.click();
    await banner.getByRole('button', { name: labels.allow, exact: true }).click();
    await expect(settings).toBeFocused();
    await expect.poll(() => external).toEqual([pixel]);
    expect(errors).toEqual([]);
  });
}

test('consent: withdrawing works in a browser that refuses storage', async ({ page }) => {
  const { external, errors } = await watch(page);
  await page.addInitScript(() => {
    for (const name of ['getItem', 'setItem']) Storage.prototype[name] = () => { throw new DOMException('Refused', 'SecurityError'); };
  });
  await page.goto(origin + '/');
  const banner = page.getByRole('region', { name: 'Cookies' });
  await banner.getByRole('button', { name: 'Allow', exact: true }).click();
  await expect.poll(() => external).toEqual([pixel]);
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
      localStorage.setItem('mr-software-consent', 'allow');
      sessionStorage.setItem('seeded', '1');
    }
    Storage.prototype.setItem = () => { throw new DOMException('Full', 'QuotaExceededError'); };
  });
  await page.goto(origin + '/');
  await expect.poll(() => external).toEqual([pixel]);
  external.length = 0;
  const banner = page.getByRole('region', { name: 'Cookies' });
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
      localStorage.setItem('mr-software-consent', 'allow');
      sessionStorage.setItem('seeded', '1');
    }
    for (const name of ['setItem', 'removeItem']) Storage.prototype[name] = () => { throw new DOMException('Read-only', 'SecurityError'); };
  });
  await page.goto(origin + '/');
  await expect.poll(() => external).toEqual([pixel]);
  await page.context().addCookies([{ name: '_fbp', value: 'fb.1.1.1', url: origin }]);
  external.length = 0;
  let reloaded = false;
  page.on('load', () => { reloaded = true; });
  await page.getByRole('button', { name: 'Cookie settings', exact: true }).click();
  await page.getByRole('region', { name: 'Cookies' }).getByRole('button', { name: 'Only necessary', exact: true }).click();
  // The page stays, because a reload would read the old Allow and load the pixel again. Meta's own switch turns it off here.
  await expect.poll(() => queue(page)).toEqual([['set', 'autoConfig', false, '1581741323220105'], ['init', '1581741323220105'], ['track', 'PageView'], ['consent', 'revoke']]);
  await page.waitForLoadState('networkidle');
  expect(reloaded).toBe(false);
  expect(await page.context().cookies()).toEqual([]);
  expect(external).toEqual([]);
  // Allowing again on the same page switches the same pixel back on.
  await page.getByRole('button', { name: 'Cookie settings', exact: true }).click();
  await page.getByRole('region', { name: 'Cookies' }).getByRole('button', { name: 'Allow', exact: true }).click();
  await expect.poll(() => queue(page)).toEqual([['set', 'autoConfig', false, '1581741323220105'], ['init', '1581741323220105'], ['track', 'PageView'], ['consent', 'revoke'], ['consent', 'grant']]);
  expect(reloaded).toBe(false);
  expect(errors).toEqual([]);
});
