import { once } from 'node:events';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

const files = new Map([
  ['/cms/assets/_astro/section-templates.js', ['section-templates.js', 'text/javascript']],
  ['/cms/', ['index.html', 'text/html']],
  ['/cms/assets/_astro/room-editor.css', ['room-editor.css', 'text/css']],
  ['/cms/assets/_astro/room-editor.js', ['room-editor.js', 'text/javascript']],
  ['/cms/assets/_astro/room-contract.js', ['room-contract.js', 'text/javascript']],
  ['/cms/assets/_astro/room-rich-text.js', ['room-rich-text.js', 'text/javascript']],
  ['/cms/assets/_astro/room-modules.js', ['room-modules.js', 'text/javascript']],
  ['/cms/assets/_astro/room-visual.js', ['room-visual.js', 'text/javascript']],
  ['/cms/assets/_astro/site-preview.js', ['site-preview.js', 'text/javascript']],
  ['/cms/assets/_astro/shop-frame.js', ['shop-frame.js', 'text/javascript']],
  ['/cms/assets/_astro/open-backoffice.js', ['open-backoffice.js', 'text/javascript']],
  ['/cms/assets/_astro/room-product.js', ['room-product.js', 'text/javascript']],
]);
const catalogueVersion = 'dff828e197c75e55bfe0280a8f771ae709afad1cc8ea84fe6bc81cd043a27c63';
const fields = [
  { id: 'cms_2b3zvb6f', label: 'Overskrift', kind: 'plain', maxLength: 100,
    defaults: { da: { text: 'Smoothies på lidt plads' }, en: { text: '' } } },
];
const starting = 'Editoren starter op. Det tager som regel under et minut.';

async function editor(page, failures) {
  const server = createServer(async (req, res) => {
    const file = files.get(req.url);
    if (!file) return res.writeHead(404).end();
    res.writeHead(200, { 'content-type': file[1], 'content-security-policy': "default-src 'self'; form-action 'none'" });
    res.end(await readFile(new URL('../../cms/room-browser/' + file[0], import.meta.url)));
  }).listen(0, '127.0.0.1');
  const seen = { open: 0 };
  try {
    await once(server, 'listening');
    await page.route('**/api/cms/room/*', route => {
      const op = new URL(route.request().url()).pathname.split('/').at(-1);
      if (op === 'open') {
        // A stopped CMS: the origin answers 503 until the CMS is up.
        if (++seen.open <= failures) return route.fulfill({ status: 503, json: { error: { code: 'platform_unavailable' } } });
        return route.fulfill({ json: { context: { catalogueVersion }, canEdit: true, canPublish: false,
          record: { catalogueVersion, fields } } });
      }
      if (op === 'room-modules-read') return route.fulfill({ json: { version: null, draft: null, publishedRevision: null, canRollback: false } });
      return route.fulfill({ status: 404 });
    });
    await page.clock.install();
    await page.goto('http://127.0.0.1:' + server.address().port + '/cms/');
  } catch (issue) {
    server.close();
    throw issue;
  }
  return { server, seen };
}

test('the Room editor waits for a CMS that is starting, then opens the draft', async ({ page }) => {
  const { server, seen } = await editor(page, 4);
  try {
    await expect(page.locator('#cms-status')).toHaveText(starting);
    await expect(page.locator('#main')).toHaveAttribute('aria-busy', 'true');
    await expect(page.locator('#cms-error')).toBeHidden();
    await expect.poll(async () => { await page.clock.fastForward(5_000); return seen.open; }, { intervals: [50] }).toBe(5);
    await expect(page.locator('textarea[data-field="cms_2b3zvb6f"][data-locale="da"]')).toHaveValue('Smoothies på lidt plads');
    await expect(page.locator('#cms-status')).not.toHaveText(starting);
    await expect(page.locator('#cms-error')).toBeHidden();
    await expect(page.locator('#main')).toHaveAttribute('aria-busy', 'false');
  } finally { server.close(); }
});

test('the Room editor stops waiting for a CMS that never answers and says so', async ({ page }) => {
  const { server, seen } = await editor(page, Infinity);
  try {
    await expect(page.locator('#cms-status')).toHaveText(starting);
    let waited = 0;
    await expect.poll(async () => {
      await page.clock.fastForward(2_000);
      waited += 2_000;
      return page.locator('#cms-error').isVisible();
    }, { intervals: [50], timeout: 30_000 }).toBe(true);
    expect(waited).toBeGreaterThanOrEqual(60_000);
    expect(seen.open).toBeGreaterThanOrEqual(5);
    expect(seen.open).toBeLessThanOrEqual(21);
    await expect(page.locator('#cms-error')).toHaveText('Kladden kunne ikke hentes. Genindlæs siden for at prøve igen.');
    await expect(page.locator('#main')).toHaveAttribute('aria-busy', 'false');
  } finally { server.close(); }
});
