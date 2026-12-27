import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test as base, expect } from '@playwright/test';
import { mediaPages, mediaSlots } from '../../cms/site-media-slots.mjs';
import { createAzurePlatformCmsOrigin } from '../../tools/azure-platform-cms-origin.mjs';
import { packageAzurePlatformCms } from '../../tools/package-azure-platform-cms.mjs';
import { buildAzureHomeCatalogue } from '../../tools/platform-azure-home-catalogue.mjs';
import { fakeAuthy, fixtureOwner, platformFixture, settings } from '../helpers/platform-cms-fixture.mjs';

const origin = 'https://cms.mrsoftware.dk';
const editor = origin + '/backoffice/cms/platform/';
const privateBackend = 'https://ca-platform-cms-prod.fixture1.swedencentral.azurecontainerapps.io';

const test = base.extend({
  cms: async ({ context, page }, use) => {
    const temp = await mkdtemp(join(tmpdir(), 'platform-cms-media-'));
    const platform = platformFixture(buildAzureHomeCatalogue(
      JSON.parse(await readFile(new URL('../../tools/azure-homepage-content.json', import.meta.url), 'utf8'))).documents['home-page'].fields);
    let server;
    try {
      await packageAzurePlatformCms('.commercial-dist', join(temp, 'bundle'));
      server = await createAzurePlatformCmsOrigin(join(temp, 'bundle'), { ...settings, PLATFORM_CMS_PRIVATE_BACKEND: privateBackend },
        { authy: fakeAuthy, ownerSubject: fixtureOwner, fetcher: platform.fetcher, backendFingerprint: createHash('sha256').update(privateBackend).digest('hex') });
      server.listen(0, '127.0.0.1');
      await once(server, 'listening');
      await context.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        const response = await route.fetch({ url: 'http://127.0.0.1:' + server.address().port + url.pathname + url.search,
          headers: { ...await route.request().allHeaders(), host: url.host }, maxRedirects: 0 });
        try { await route.fulfill({ response }); } finally { await response.dispose(); }
      });
      await context.addCookies([{ name: '__Host-mr-platform-cms', value: 'cms-fixture-token', url: origin, secure: true, httpOnly: true }]);
      await use({ page, platform });
    } finally {
      try {
        if (server) await new Promise((resolve, reject) => {
          server.close(error => error ? reject(error) : resolve());
          server.closeAllConnections();
        });
      } finally { await rm(temp, { recursive: true, force: true }); }
    }
  },
});

const sideways = locator => locator.evaluate(node => {
  const doc = node.contentDocument ?? node.ownerDocument;
  return doc.documentElement.scrollWidth - doc.defaultView.innerWidth;
});

test('the owner sees every place, what is missing, and where it sits on the page', async ({ cms: { page, platform } }) => {
  await page.goto(editor);
  await page.getByText('Billeder og film', { exact: true }).click();
  const panel = page.locator('#cms-media'), frame = page.locator('#cms-media-frame'), rows = page.locator('#cms-media-list button');
  const actual = page.frameLocator('#cms-media-frame');
  let missing = 0;
  for (const [id, name] of Object.entries(mediaPages)) {
    const slots = mediaSlots.filter(slot => slot.page === id);
    await panel.getByRole('button', { name: new RegExp('^' + name + ' \\d+ af ' + slots.length + '$') }).click();
    await expect(rows.locator('strong')).toHaveText(slots.map(slot => slot.title));
    await expect(actual.locator('[data-media-slot]')).toHaveCount(slots.length);
    const empty = await actual.locator('[data-media-empty]').count();
    await expect(rows.filter({ hasText: 'Mangler' })).toHaveCount(empty);
    missing += empty;
    expect(await sideways(frame), id).toBeLessThanOrEqual(0);
  }
  await expect(page.locator('#cms-media-count')).toHaveText(`${mediaSlots.length - missing} af ${mediaSlots.length} på plads`);

  await rows.filter({ hasText: 'Hvad er Roady?' }).click();
  const film = actual.locator('[data-media-slot="roady-film"]');
  await expect(film).toHaveAttribute('data-media-shown', '');
  await expect(film).toBeInViewport();
  await expect(film).toContainText('Film mangler');
  await expect(page).toHaveURL(/#media-roady-film$/);
  await actual.locator('[data-media-slot="roady-screen"]').click();
  await expect(rows.filter({ hasText: 'Hvad kan det?' })).toHaveAttribute('aria-pressed', 'true');
  await expect(film).not.toHaveAttribute('data-media-shown');
  expect(await sideways(panel)).toBeLessThanOrEqual(0);
  expect(platform.calls.some(call => ['draft', 'publish', 'publish-preview'].includes(call.operation))).toBe(false);
});

test('a link to one place opens on that place, also after a reload', async ({ cms: { page } }) => {
  await page.goto(editor + '#media-home-william');
  for (const visit of ['first', 'reload']) {
    if (visit === 'reload') await page.reload();
    const place = page.frameLocator('#cms-media-frame').locator('[data-media-slot="home-william"]');
    await expect(place).toHaveAttribute('data-media-shown', '');
    const row = page.locator('#cms-media-list button[aria-pressed="true"]');
    await expect(row).toContainText('Holdet: William');
    // Beside the page, the row and its place are in view together. On a phone the place comes first.
    if (page.viewportSize().width > 880) await expect(row).toBeInViewport();
  }
});


test('each parcel picture in the private preview can be selected without moving away', async ({ cms: { page } }) => {
  await page.goto(editor + '#media-home-ready');
  const actual = page.frameLocator('#cms-media-frame');
  const rows = page.locator('#cms-media-list button');
  const scenes = ['home-ready', 'home-underway', 'home-ramp', 'home-arrived'];
  await expect(actual.locator('#minimum-motion')).toBeChecked();
  await expect(actual.locator('#minimum-motion')).toBeDisabled();
  await expect(actual.locator('.minimum-journey-image')).toHaveCount(scenes.length);
  for (const id of scenes) {
    await rows.and(page.locator(`[data-slot="${id}"]`)).click();
    const picture = actual.locator(`[data-media-slot="${id}"]`);
    await expect(picture).toHaveAttribute('data-media-shown', '');
    await expect(picture).toBeInViewport();
    await expect(page).toHaveURL(new RegExp(`#media-${id}$`));
  }
});


test('changing or reselecting a page clears the marked row, preview and place URL', async ({ cms: { page } }) => {
  await page.goto(editor + '#media-home-ready');
  const panel = page.locator('#cms-media');
  const rows = page.locator('#cms-media-list button');
  const actual = page.frameLocator('#cms-media-frame');
  await expect(rows.and(page.locator('[aria-pressed="true"]'))).toHaveCount(1);
  await expect(actual.locator('[data-media-shown]')).toHaveCount(1);
  await panel.locator('[data-page="home"]').click();
  await expect(rows.and(page.locator('[aria-pressed="true"]'))).toHaveCount(0);
  await expect(actual.locator('[data-media-shown]')).toHaveCount(0);
  // Preserve the main CMS document deep link; only the media fragment is cleared.
  await expect(page).toHaveURL(editor + '?document=home-page');
  await rows.and(page.locator('[data-slot="home-ready"]')).click();
  await expect(page).toHaveURL(/#media-home-ready$/);
  await panel.locator('[data-page="roady"]').click();
  await expect(rows.and(page.locator('[aria-pressed="true"]'))).toHaveCount(0);
  await expect(actual.locator('[data-media-slot="roady-film"]')).toBeVisible();
  await expect(actual.locator('[data-media-shown]')).toHaveCount(0);
  await expect(page).toHaveURL(editor + '?document=home-page');
});
