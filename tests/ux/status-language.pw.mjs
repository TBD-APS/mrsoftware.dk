import { test, expect } from '@playwright/test';
import { startSite } from '../../tools/ux-site.mjs';
import { prepareContext } from './fixtures.mjs';

test('the daily release list distinguishes published, missing and stale versions in both languages', async ({ page, context }) => {
  const app = await startSite();
  try {
    await prepareContext(context, app.base);
    const snapshot = {
      checkedAt: '2026-12-01T07:00:00.000Z', stale: true, apps: {
        website: { status: 'released', version: '1.0.1', publishedAt: '2026-11-30T06:00:00.000Z' },
        producey: { status: 'unavailable', version: '0.1.1', publishedAt: '2026-11-30T08:00:00.000Z' },
        tradey: { status: 'unreleased' },
        shippy: { status: 'unavailable' },
        roady: { status: 'unreleased' },
      },
      history: {
        website: [
          { version: '1.0.1', publishedAt: '2026-11-30T06:00:00.000Z', notes: { da: ['Hurtigere navigation'], en: ['Faster navigation'] } },
          { version: '1.0.0', publishedAt: '2026-11-29T06:00:00.000Z', notes: { da: ['Første udgivelse'], en: ['First release'] } },
        ],
      },
    };
    await context.route('**/api/app-versions', route => route.fulfill({ json: snapshot }));
    await context.route('**/api/version', route => route.fulfill({ json: { version: '1.0.2', revision: 'internal-revision' } }));
    const base = app.base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk');
    for (const [prefix, title, noRelease, stale, lastKnown] of [
      ['', 'Release versions', 'No version released', 'out of date', 'Last known version'],
      ['da/', 'Versionsoversigt', 'Ingen udgivet version', 'ikke blevet opdateret', 'Senest kendte version'],
    ]) {
      await page.goto(`${base}${prefix}status/#versions`);
      await expect(page.getByRole('heading', { name: title })).toBeVisible();
      const versions = page.locator('#versions');
      await expect(versions.getByRole('status')).toContainText(stale);
      await expect(versions.locator('[data-version-app="website"]')).toContainText('1.0.1');
      await expect(versions.locator('#live-website-version')).toContainText('1.0.2');
      await expect(versions.locator('[data-version-app="producey"]')).toContainText(lastKnown);
      await expect(versions.locator('[data-version-app="tradey"]')).toContainText(noRelease);
      await expect(versions.locator('[data-version-app="roady"]')).toContainText(noRelease);
      await expect(versions.locator('[data-version-app="shippy"] [data-version-number]')).toHaveText('—');
      expect(await versions.evaluate(section => section.scrollWidth - section.clientWidth)).toBeLessThanOrEqual(1);

      const history = page.locator('#release-history');
      await versions.locator('[data-version-app="website"] a').click();
      await expect(history.getByText(prefix ? 'Hurtigere navigation' : 'Faster navigation')).toBeVisible();
      await history.locator('summary').filter({ hasText: '1.0.0' }).click();
      await expect(history.getByText(prefix ? 'Første udgivelse' : 'First release')).toBeVisible();
      await versions.locator('[data-version-app="roady"] a').click();
      await expect(history.locator('select')).toHaveValue('roady');
      await expect(history.getByRole('status')).toHaveText(prefix ? 'Der er endnu ingen stabil udgivelse.' : 'No stable release yet.');
      await page.goto(`${base}${prefix}status/#release-history`);
      await expect.poll(async () => (await history.boundingBox())?.y ?? Infinity).toBeLessThan(150);
    }
  } finally { await app.close(); }
});

for (const language of ['en', 'da']) {
  test(`${language}: the status page shows no repository graph and no green from a static ping`, async ({ page, context }) => {
    const app = await startSite();
    try {
      await prepareContext(context, app.base);
      const pings = [];
      await context.route(/\/ping\.json$|^https:\/\/www\.mrsoftware\.dk\/$/, route => {
        pings.push(route.request().url());
        return route.abort();
      });
      await context.route('**/api/app-versions', route => route.fulfill({ json: {
        checkedAt: '2026-12-01T07:00:00.000Z', stale: false,
        apps: { website: { status: 'released', version: '1.0.1', publishedAt: '2026-11-30T06:00:00.000Z' } },
      } }));
      const base = app.base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk');
      await page.goto(base + (language === 'da' ? 'da/' : '') + 'status/');
      await expect(page.locator('.page-hero .lead')).toHaveText(language === 'da'
        ? 'Kan du læse denne side, er websitet oppe. Nedenfor står de problemer, vi har bekræftet for kunder, og den seneste udgivelse af hvert produkt.'
        : 'If you can read this page, the website is up. Below are the issues we have confirmed for customers and the latest release of each product.');
      await expect(page.locator('#version-list table').getByRole('columnheader')).toHaveText(language === 'da'
        ? ['Produkt', 'Version', 'Udgivelsesstatus'] : ['Product', 'Version', 'Release status']);
      await expect(page.locator('#versions [data-version-app="website"]')).toContainText('1.0.1');
      await expect(page.locator('#repository-graph, #repository-network, #services, #last-check, .status-services')).toHaveCount(0);
      await expect(page.locator('#main')).not.toContainText(/repositor|repos\b|ping\.json|GitHub Pages/i);
      expect(pings).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    } finally { await app.close(); }
  });
}
