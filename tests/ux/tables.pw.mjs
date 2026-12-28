import { test, expect } from '@playwright/test';
import { startSite } from '../../tools/ux-site.mjs';
import { prepareContext } from './fixtures.mjs';

// SAS-624: tables have named regions, real column headers, and every column can be reached on a phone.
const publicBase = base => base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk');
async function expectHeaderRow(table) {
  await expect(table.locator('thead th:not([scope="col"])')).toHaveCount(0);
  await expect(table.locator('thead th')).not.toHaveCount(0);
}

for (const language of ['en', 'da']) {
  const prefix = language === 'da' ? 'da/' : '';

  test(`${language}: validation tables are named, and every column of the test landscape can be reached`, async ({ page, context }, testInfo) => {
    const app = await startSite();
    try {
      await prepareContext(context, app.base);
      await page.goto(publicBase(app.base) + prefix + 'sikkerhed-og-dataprivatliv/saadan-validerer-vi-os-selv/');
      const regions = page.locator('.table-wrap');
      await expect(regions).toHaveCount(6);
      const names = await regions.evaluateAll(nodes => nodes.map(node => node.getAttribute('aria-label')));
      expect(names.filter(name => !name || /^(?:Table|Tabel)$/.test(name))).toEqual([]);
      expect(new Set(names).size).toBe(6);
      for (const region of await regions.all()) {
        await expect(region).toHaveAttribute('role', 'region');
        await expect(region).toHaveAttribute('tabindex', '0');
        await expectHeaderRow(region.locator('table'));
      }

      // Two tables share the most columns. The landscape is the one that actually overflows its region.
      const landscapeIndex = await regions.evaluateAll(nodes => {
        let best = 0;
        for (let i = 1; i < nodes.length; i += 1) {
          const overflow = nodes[i].scrollWidth - nodes[i].clientWidth;
          const bestOverflow = nodes[best].scrollWidth - nodes[best].clientWidth;
          if (overflow > bestOverflow || (overflow === bestOverflow && nodes[i].scrollWidth > nodes[best].scrollWidth)) best = i;
        }
        return best;
      });
      const landscape = regions.nth(landscapeIndex);
      await expect(landscape.getByRole('columnheader')).toHaveCount(4);

      if (testInfo.project.name === 'phone') {
        // Wider than the phone: the region scrolls rather than the page.
        expect(await landscape.evaluate(node => node.scrollWidth - node.clientWidth)).toBeGreaterThan(0);
        // The keyboard reaches the last column.
        await landscape.focus();
        for (let step = 0; step < 8; step += 1) await page.keyboard.press('ArrowRight');
        await expect.poll(() => landscape.evaluate(node => node.scrollWidth - node.clientWidth - node.scrollLeft)).toBeLessThanOrEqual(1);
        const last = await landscape.locator('thead th').last().evaluate(cell => {
          const region = cell.closest('.table-wrap').getBoundingClientRect();
          const box = cell.getBoundingClientRect();
          return { left: box.left - region.left, right: region.right - box.right };
        });
        expect(last.left).toBeGreaterThanOrEqual(0);
        // Use the same one-pixel tolerance at the trailing edge as at scroll end.
        expect(last.right).toBeGreaterThanOrEqual(-1);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    } finally {
      await app.close();
    }
  });

  test(`${language}: the status version table has real column headers`, async ({ page, context }) => {
    const app = await startSite();
    try {
      await prepareContext(context, app.base);
      await context.route('**/api/app-versions', route => route.fulfill({ json: {
        checkedAt: '2026-12-01T07:00:00.000Z', stale: false, apps: {
          website: { status: 'released', version: '1.0.1', publishedAt: '2026-11-30T06:00:00.000Z' },
          shippy: { status: 'unreleased' },
        },
      } }));
      await page.goto(publicBase(app.base) + prefix + 'status/');
      const versions = page.locator('#version-list table');
      await expect(versions.getByRole('columnheader')).toHaveCount(3);
      await expectHeaderRow(versions);
    } finally {
      await app.close();
    }
  });
}
