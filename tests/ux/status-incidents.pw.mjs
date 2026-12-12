import { expect, test } from '@playwright/test';
import { startSite } from '../../tools/ux-site.mjs';
import { compilePublicIncidents } from '../../tools/public-incidents.mjs';
import { fixtureIncidents } from '../.fixtures/status-incidents.mjs';
import { prepareContext } from './fixtures.mjs';

const assetPath = '/data/public-incidents.json';
const incidents = compilePublicIncidents(fixtureIncidents);

for (const { language, route, other, copy } of [
  {
    language: 'da', route: '/da/status/', other: '/status/',
    copy: {
      known: 'Kendte problemer', empty: 'Ingen offentliggjorte hændelser', unavailable: 'Status ikke tilgængelig',
      noActive: 'Ingen aktive offentliggjorte hændelser', fixing: 'Retter', investigating: 'Undersøger',
      resolved: 'Løst', history: 'Løste hændelser', workaround: 'Midlertidig løsning', updated: 'Senest opdateret',
      contact: 'Tal med os', link: '/da/contact/',
    },
  },
  {
    language: 'en', route: '/status/', other: '/da/status/',
    copy: {
      known: 'Known issues', empty: 'No published incidents', unavailable: 'Status unavailable',
      noActive: 'No published active incidents', fixing: 'Fixing', investigating: 'Investigating',
      resolved: 'Resolved', history: 'Resolved history', workaround: 'Workaround', updated: 'Last updated',
      contact: 'Talk to us', link: '/contact/',
    },
  },
]) {
  test(`${language}: published incident lists separate empty, unavailable, active and resolved states`, async ({ page, context }, info) => {
    const app = await startSite();
    try {
      const origin = new URL(app.base).origin.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk');
      await prepareContext(context, app.base);
      await context.route('**/www.mrsoftware.dk/', request => request.fulfill({ headers: { 'Access-Control-Allow-Origin': '*' }, body: 'OK' }));
      await page.goto(origin + route);
      expect((await context.request.get(`http://127.0.0.1:${new URL(origin).port}/tools/.status-incidents/approved.json`)).status()).toBe(403);
      await expect(page.locator('.language-switch')).toHaveAttribute('href', other);
      await expect(page.locator('#main-nav').getByRole('link', { name: copy.contact, includeHidden: true })).toHaveAttribute('href', copy.link);
      const section = page.getByRole('region', { name: copy.known });
      const message = section.getByRole('status');
      const history = section.locator('#resolved-incidents');

      let result = { json: [] };
      await context.route('**' + assetPath, request => request.fulfill(result));
      await page.reload();
      await expect(message).toHaveText(copy.empty);
      await expect(history).toBeHidden();
      await expect(page.locator('#last-check')).toContainText('2/2');
      await info.attach(`status-${language}-${info.project.name}-empty`, { body: await page.screenshot(), contentType: 'image/png' });

      for (const invalid of [{ status: 404 }, { json: [{ ...incidents[0], audience: 'private' }] }]) {
        result = invalid;
        await page.reload();
        await expect(message).toHaveText(copy.unavailable);
        await expect(section.getByRole('listitem')).toHaveCount(0);
      }

      result = { json: incidents };
      await page.reload();
      const active = section.getByRole('list', { name: copy.known }).getByRole('listitem');
      await expect(active).toHaveCount(2);
      await expect(active.first()).toContainText('Shippy');
      await expect(active.first()).toContainText(copy.fixing);
      await expect(active.first()).toContainText(incidents[0].impact[language]);
      await expect(active.first()).toContainText(copy.workaround + ': ' + incidents[0].workaround[language]);
      await expect(active.first()).toContainText(copy.updated);
      await expect(active.first().locator('time')).toHaveAttribute('datetime', incidents[0].updatedAt);
      await expect(active.last()).toContainText(copy.investigating);
      await expect(active.last()).not.toContainText(copy.workaround);
      await expect(history.getByRole('heading', { name: copy.history })).toBeVisible();
      const resolved = history.getByRole('listitem');
      await expect(resolved).toContainText('Workslip');
      await expect(resolved).toContainText(copy.resolved);
      await expect(resolved).toContainText(incidents[2].impact[language]);
      await expect(message).toBeHidden();
      await expect(section.getByRole('link')).toHaveCount(0);
      for (const width of info.project.name === 'phone' ? [320, 390, 639] : [1440]) {
        await page.setViewportSize({ width, height: page.viewportSize().height });
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${width}px page`).toBeLessThanOrEqual(1);
      }
      if (info.project.name === 'phone') await page.setViewportSize({ width: 390, height: 844 });
      await section.scrollIntoViewIfNeeded();
      await info.attach(`status-${language}-${info.project.name}-test-example`, { body: await section.screenshot(), contentType: 'image/png' });

      result = { json: [incidents[2]] };
      await page.reload();
      await expect(message).toHaveText(copy.noActive);
      await expect(resolved).toHaveCount(1);
      await expect(active).toHaveCount(0);
    } finally { await app.close(); }
  });
}
