import { test, expect } from '@playwright/test';
import { startSite } from '../../tools/ux-site.mjs';
const papers = [
  'saassy-medical-platform-research-paper.pdf',
  'donor-network-consolidation-research-paper.pdf',
];

// Existing direct addresses retain the papers and method sections after
// research is removed from the homepage and shared navigation.
test('Research remains available by direct address with working sections and papers', async ({ page, context, request }, testInfo) => {
  const app = await startSite();
  try {
    // Exercise real HTTP for the browser's download manager. The shared
    // dashboard fixture fulfils a synthetic hostname rather than serving it.
    // Keep every request confined to this test's own loopback server.
    const base = `http://127.0.0.1:${new URL(app.base).port}/`;
    await context.route('**/*', route => new URL(route.request().url()).origin === new URL(base).origin
      ? route.continue() : route.abort());
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));

    await page.goto(base + 'research/');

    await expect(page).toHaveURL(/\/research\/$/);
    await expect(page.getByRole('heading', { level: 1, name: 'How we test ideas before building them.' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toBeInViewport();
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.locator('.toc a').first()).toHaveAttribute('href', '#papers');
    await expect(page.locator('.page-body > section').first()).toHaveAttribute('id', 'papers');

    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: 'How we test ideas before building them.' })).toBeVisible();

    for (const id of ['principles', 'decision-gates', 'evaluation', 'papers']) {
      await page.locator(`.toc a[href="#${id}"]`).click();
      await expect(page).toHaveURL(new RegExp(`#${id}$`));
      await expect(page.locator(`#${id}`)).toBeVisible();
    }

    for (const paper of papers) {
      const response = await request.get(`http://127.0.0.1:${new URL(app.base).port}/research/${paper}`);
      expect(response.status()).toBe(200);
      expect(response.headers()['content-type']).toContain('application/pdf');
      expect((await response.body()).subarray(0, 4).toString()).toBe('%PDF');
      const downloadPromise = page.waitForEvent('download', { timeout: 10_000 });
      const paperLink = page.locator(`.research-paper[href="/research/${paper}"]`);
      await expect(paperLink).toHaveAccessibleName(/Research proposal.*PDF in Danish/);
      await paperLink.click();
      const download = await downloadPromise;
      expect(download.suggestedFilename()).toBe(paper);
      expect(await download.failure()).toBeNull();
    }

    await page.goto(base + 'research/');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    expect(errors).toEqual([]);
    await testInfo.attach(`research-${testInfo.project.name}`, {
      body: await page.screenshot({ fullPage: true }), contentType: 'image/png',
    });
  } finally {
    await app.close();
  }
});
