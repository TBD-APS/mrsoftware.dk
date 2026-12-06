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
        guessy: { status: 'unavailable', version: '0.1.1', publishedAt: '2026-11-30T08:00:00.000Z' },
        boney: { status: 'unreleased' },
        shippy: { status: 'unavailable' },
        'new-app': { status: 'unreleased' },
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
      await expect(versions.locator('[data-version-app="guessy"]')).toContainText(lastKnown);
      await expect(versions.locator('[data-version-app="boney"]')).toContainText(noRelease);
      await expect(versions.locator('[data-version-app="new-app"]')).toContainText(noRelease);
      await expect(versions.locator('[data-version-app="shippy"] [data-version-number]')).toHaveText('—');
      expect(await versions.evaluate(section => section.scrollWidth - section.clientWidth)).toBeLessThanOrEqual(1);

      const history = page.locator('#release-history');
      await versions.locator('[data-version-app="website"] a').click();
      await expect(history.getByText(prefix ? 'Hurtigere navigation' : 'Faster navigation')).toBeVisible();
      await history.locator('summary').filter({ hasText: '1.0.0' }).click();
      await expect(history.getByText(prefix ? 'Første udgivelse' : 'First release')).toBeVisible();
      await versions.locator('[data-version-app="new-app"] a').click();
      await expect(history.locator('select')).toHaveValue('new-app');
      await expect(history.getByRole('status')).toHaveText(prefix ? 'Der er endnu ingen stabil udgivelse.' : 'No stable release yet.');
      await page.goto(`${base}${prefix}status/#release-history`);
      await expect.poll(async () => (await history.boundingBox())?.y ?? Infinity).toBeLessThan(150);
    }
  } finally { await app.close(); }
});

test('the repository graph selects documented connections and includes repos without edges', async ({ page, context }) => {
  const app = await startSite();
  try {
    await prepareContext(context, app.base);
    await context.route('**/api/app-versions', route => route.fulfill({ json: {
      checkedAt: '2026-12-01T07:00:00.000Z', stale: false, apps: Object.fromEntries(
        ['website', 'boney', 'authy', 'shippy', 'greeny', 'test-app'].map(id => [id, { status: 'unreleased' }])
      ),
    } }));
    const base = app.base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk');
    await page.goto(base + 'da/status/#versions');
    await page.getByRole('link', { name: 'Se forbindelser mellem repos' }).click();
    const network = page.locator('#repository-network');
    const details = network.locator('.repository-connections');
    await expect(network.getByRole('button')).toHaveCount(6);
    await expect(network.getByRole('button', { name: 'Boney' })).toHaveAttribute('aria-pressed', 'true');
    const shippy = network.getByRole('button', { name: 'Shippy' });
    await shippy.focus();
    await shippy.press('Enter');
    await expect(shippy).toHaveAttribute('aria-pressed', 'true');
    await expect(details.getByRole('heading')).toHaveText('Shippy');
    await expect(details.getByRole('listitem')).toHaveText(['Boney Fælles komponenter', 'Authy Login', 'Greeny Integrationskontrakt']);
    await network.getByRole('button', { name: 'Test App' }).click();
    await expect(details.getByText('Ingen dokumenterede forbindelser i grafen.')).toBeVisible();
    expect(await network.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
  } finally { await app.close(); }
});

for (const [language, missingRuntime] of [['en', false], ['da', false], ['da', true]]) {
  test(`${language}${missingRuntime ? ' without the locale script' : ''}: service results and completion stay in the selected language`, async ({ page, context }, info) => {
    const app = await startSite();
    try {
      await prepareContext(context, app.base);
      if (missingRuntime) await context.route('**/js/site-locale.da.js', route => route.abort());
      let failures = false;
      const unwantedProbes = [];
      await context.route(/^https:\/\/(?:saassy|dev)\.mrsoftware\.dk\//, route => {
        unwantedProbes.push(route.request().url());
        return route.abort();
      });
      await context.route(/\/ping\.json$|^https:\/\/www\.mrsoftware\.dk\/$/, route => {
        const url = new URL(route.request().url());
        const status = failures && url.pathname === '/ping.json' ? 503 : 200;
        return route.fulfill({ status, headers: { 'Access-Control-Allow-Origin': '*' }, contentType: 'application/json', body: '{"status":"ok"}' });
      });
      const base = app.base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk');
      for (const failed of [false, true]) {
        failures = failed;
        await page.goto(base + (language === 'da' ? 'da/' : '') + 'status/');
        const last = page.locator('#last-check');
        const count = failed ? '1/2' : '2/2';
        await expect(last).toHaveText(language === 'da'
          ? new RegExp(`^Seneste kontrol: .* ${count} tjenester svarede korrekt\\.$`)
          : new RegExp(`^Last check: .* ${count} services responded correctly\\.$`));
        await expect(page.locator('#svc-mrsoftware .value')).toHaveText(failed ? (language === 'da' ? 'Nede' : 'Down') : 'OK');
        await expect(page.locator('#svc-www .value')).toHaveText('OK');
        await expect(page.locator('#services .stat')).toHaveCount(2);
        await expect(page.locator('.status-services tbody tr')).toHaveCount(2);
        expect(unwantedProbes).toEqual([]);
        if (failed) await expect(page.locator('#svc-mrsoftware .label')).toContainText(language === 'da' ? 'ping HTTP 503' : 'probe HTTP 503');
      }
      // Every monitored service remains readable without panning a table on a phone.
      const table = page.locator('.status-services-wrap');
      expect(await table.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
      if (info.project.name === 'phone') {
        const labels = page.locator('.status-field-label');
        await expect(labels).toHaveText(Array(2).fill(language === 'da'
          ? ['Tjeneste', 'Slutpunkt', 'Hvad det beviser']
          : ['Service', 'Endpoint', 'What it proves']).flat());
        const viewport = page.viewportSize();
        for (const width of [320, 390, 639, 640, 768]) {
          await page.setViewportSize({ width, height: viewport.height });
          expect(await table.evaluate(node => node.scrollWidth - node.clientWidth), `${width}px table`).toBeLessThanOrEqual(1);
          expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${width}px page`).toBeLessThanOrEqual(1);
          for (const label of await labels.all()) {
            if (width <= 639) await expect(label).toBeVisible();
            else await expect(label).toBeHidden();
          }
        }
        await page.setViewportSize(viewport);
      }
      await info.attach(`status-${language}-${info.project.name}`, { body: await page.screenshot(), contentType: 'image/png' });
    } finally { await app.close(); }
  });
}
