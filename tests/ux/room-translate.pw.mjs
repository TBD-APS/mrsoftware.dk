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
  { id: 'cms_a6d8pmjn', label: 'Indledning', kind: 'plain', maxLength: 240,
    defaults: { da: { text: 'Frisk frugt hver dag' }, en: { text: '' } } },
];

async function editor(page, translate) {
  const server = createServer(async (req, res) => {
    const file = files.get(req.url);
    if (!file) return res.writeHead(404).end();
    res.writeHead(200, { 'content-type': file[1], 'content-security-policy': "default-src 'self'; form-action 'none'" });
    res.end(await readFile(new URL('../../cms/room-browser/' + file[0], import.meta.url)));
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  await page.route('**/api/cms/room/*', async route => {
    const op = new URL(route.request().url()).pathname.split('/').at(-1);
    if (op === 'open') return route.fulfill({ json: { context: { catalogueVersion }, canEdit: true, canPublish: false,
      record: { catalogueVersion, fields } } });
    if (op === 'room-modules-read') return route.fulfill({ json: { version: null, draft: null, publishedRevision: null, canRollback: false } });
    if (op === 'translate') return translate(route, route.request().postDataJSON());
    return route.fulfill({ status: 404 });
  });
  await page.goto('http://127.0.0.1:' + server.address().port + '/cms/');
  return server;
}

const box = (page, id, locale) => page.locator(`textarea[data-field="${id}"][data-locale="${locale}"]`);

test('Room owner fills the English text from the Danish with Argos, then saves as usual', async ({ page }) => {
  let asked;
  let answer;
  const answered = new Promise(resolve => { answer = resolve; });
  const server = await editor(page, async (route, body) => {
    asked = body;
    await answered;
    return route.fulfill({ json: { from: 'da', to: 'en', translations: ['Smoothies in a small space', 'Fresh fruit every day'] } });
  });
  try {
    const button = page.getByRole('button', { name: 'Oversæt til engelsk' });
    await button.click();
    await expect(page.locator('#cms-status')).toContainText('Oversætter til engelsk');
    await expect(box(page, 'cms_2b3zvb6f', 'da')).toBeDisabled();
    await expect(button).toBeDisabled();
    answer();
    await expect(box(page, 'cms_2b3zvb6f', 'en')).toHaveValue('Smoothies in a small space');
    await expect(box(page, 'cms_a6d8pmjn', 'en')).toHaveValue('Fresh fruit every day');
    await expect(page.locator('#cms-status')).toContainText('Oversat. Læs den engelske tekst igennem, og gem kladden.');
    await expect(box(page, 'cms_2b3zvb6f', 'da')).toBeEnabled();
    await expect(button).toBeEnabled();
    await expect(page.getByRole('button', { name: 'Gem kladden' })).toBeEnabled();
    expect(asked).toEqual({ context: { catalogueVersion }, document: 'page-room-home', from: 'da', to: 'en',
      texts: ['Smoothies på lidt plads', 'Frisk frugt hver dag'] });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  } finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
});

test('a slow Argos ends the busy state and leaves the English text as it was', async ({ page }) => {
  const server = await editor(page, route => route.fulfill({ status: 504, json: { error: { code: 'translation_timeout' } } }));
  try {
    await page.getByRole('button', { name: 'Oversæt til engelsk' }).click();
    await expect(page.locator('#cms-error')).toHaveText('Oversættelsen tog for lang tid. Prøv igen.');
    await expect(box(page, 'cms_2b3zvb6f', 'en')).toHaveValue('');
    await expect(box(page, 'cms_2b3zvb6f', 'da')).toBeEnabled();
    await expect(page.getByRole('button', { name: 'Oversæt til engelsk' })).toBeEnabled();
    await expect(page.locator('#main')).toHaveAttribute('aria-busy', 'false');
  } finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
});

test('a translate request that never answers unlocks the editor after its own wait', async ({ page }) => {
  await page.clock.install();
  const server = await editor(page, () => new Promise(() => {}));
  try {
    await page.getByRole('button', { name: 'Oversæt til engelsk' }).click();
    await expect(box(page, 'cms_2b3zvb6f', 'da')).toBeDisabled();
    await page.clock.fastForward(104_000);
    await expect(box(page, 'cms_2b3zvb6f', 'da')).toBeDisabled();
    await page.clock.fastForward(2_000);
    await expect(page.locator('#cms-error')).toHaveText('Oversættelsen tog for lang tid. Prøv igen.');
    await expect(box(page, 'cms_2b3zvb6f', 'da')).toBeEnabled();
    await expect(box(page, 'cms_2b3zvb6f', 'en')).toHaveValue('');
    await expect(page.locator('#main')).toHaveAttribute('aria-busy', 'false');
  } finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
});
