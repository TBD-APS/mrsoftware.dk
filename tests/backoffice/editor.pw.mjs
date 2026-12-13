import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

const repo = new URL('../..', import.meta.url);

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(error => error ? reject(error) : resolve(port));
    });
  });
}

async function start(root) {
  const port = await freePort();
  const child = spawn(process.execPath, [
    'node_modules/vite/bin/vite.js',
    '--config', 'backoffice/vite.config.js',
    '--host', '127.0.0.1',
    '--port', String(port),
    '--strictPort',
  ], {
    cwd: new URL(repo).pathname,
    env: { ...process.env, LINKS_ROOT: root },
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true,
  });
  const ready = new Promise((resolve, reject) => {
    let buffer = '';
    child.stdout.on('data', chunk => {
      buffer += chunk;
      const match = buffer.match(/READY (http:\/\/127\.0\.0\.1:\d+)/);
      if (match) resolve(match[1]);
    });
    child.stderr.on('data', chunk => { buffer += chunk; });
    child.on('exit', code => reject(new Error(`backoffice exited ${code}: ${buffer}`)));
  });
  return { child, ready };
}

test('a page link is added, saved, and still there after reload', async ({ page }, info) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const root = await mkdtemp(join(tmpdir(), 'site-links-'));
  await mkdir(join(root, 'data'), { recursive: true });
  const original = await readFile(new URL('../../data/links.json', import.meta.url));
  await writeFile(join(root, 'data/links.json'), original);
  const { child, ready } = await start(root);
  try {
    const base = await ready;
    await page.goto(base);
    await expect(page.getByRole('heading', { level: 1, name: 'Links between pages' })).toBeVisible();
    await page.getByRole('link', { name: 'The offer', exact: true }).click();
    await expect(page).toHaveURL(/page=the-offer$/);
    await expect(page.locator('.link-editor-preview').getByRole('link', { name: /The job/ })).toHaveAttribute('href', '/stories/the-job/');
    const label = page.getByRole('textbox', { name: 'Words on the link to The job', exact: true });
    const labelField = page.locator('.inline-field').filter({ has: label });
    const saveLabel = labelField.getByRole('button', { name: 'Save', exact: true });
    const previewTitle = page.locator('.link-editor-preview a[href="/stories/the-job/"] .related-link-title');
    const longLabel = 'x'.repeat(80);
    await expect(label).toHaveAttribute('placeholder', 'The job');
    await expect(label).toHaveCSS('border-top-width', '0px');
    await label.click();
    await expect(label).toBeFocused();
    await expect(label).toHaveCSS('box-shadow', /inset/);
    await expect(saveLabel).toBeHidden();
    await page.emulateMedia({ forcedColors: 'active' });
    await expect(label).toHaveCSS('outline-style', 'solid');
    await page.emulateMedia({ forcedColors: null });
    await label.fill('A temporary label');
    await label.press('Escape');
    await expect(label).toHaveValue('');
    await expect(saveLabel).toBeHidden();
    await label.fill(longLabel);
    await label.press('Enter');
    await expect(previewTitle).toHaveText(longLabel);
    await expect(label).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(info.project.use.viewport.width);
    await label.fill('Read the field story');
    const help = labelField.getByRole('button', { name: 'Show field info', exact: true });
    for (const control of [help, labelField.getByRole('button', { name: 'Cancel' }), saveLabel]) {
      const box = await control.boundingBox();
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
    // The target extends beyond the visible info circle.
    await help.click({ position: { x: 2, y: 2 } });
    await expect(help).toHaveAttribute('aria-expanded', 'true');
    await expect(labelField.getByText('Words shown on the link to The job.')).toBeVisible();
    await expect(previewTitle).toHaveText(longLabel);
    await label.focus();
    expect((await label.boundingBox()).width).toBeLessThanOrEqual(560);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(info.project.use.viewport.width);
    const focusedScreenshot = info.outputPath('inline-link-label.png');
    await labelField.screenshot({ path: focusedScreenshot });
    await info.attach('Click-to-edit link label', { path: focusedScreenshot, contentType: 'image/png' });
    await saveLabel.click();
    await expect(page.locator('.link-editor-preview').getByRole('link', { name: /^Read the field story/ })).toBeVisible();
    // Whitespace around an unchanged label must not become the new cancel value.
    await label.fill('  Read the field story  ');
    await saveLabel.click();
    await label.fill('Another change');
    await labelField.getByRole('button', { name: 'Cancel' }).click();
    await expect(label).toHaveValue('Read the field story');
    // Clearing the words returns the link to the page title and drops the stored label.
    await label.fill('');
    await label.press('Enter');
    await expect(previewTitle).toHaveText('The job');
    await expect(label).toHaveValue('');
    // Words typed and then clicked away from are kept.
    await label.fill('Read the field story');
    await page.getByRole('searchbox', { name: 'Find a page' }).click();
    await expect(previewTitle).toHaveText('Read the field story');
    await expect(label).toHaveValue('Read the field story');
    await expect(label).not.toBeFocused();
    // Cancel is not a click away: it reverts instead of keeping the typed words.
    await label.fill('Typed and cancelled');
    await labelField.getByRole('button', { name: 'Cancel' }).click();
    await expect(label).toHaveValue('Read the field story');
    await expect(previewTitle).toHaveText('Read the field story');
    const pending = JSON.parse(await readFile(join(root, 'data/links.json'), 'utf8'));
    expect(pending.links['the-offer'].find(link => link.id === 'to:the-job').label).toBeUndefined();
    await page.getByRole('searchbox', { name: 'Find a page' }).fill('Roadmap');
    await page.getByRole('button', { name: 'Add Roadmap', exact: true }).click();
    await expect(page.getByText('Added Roadmap.')).toBeVisible();
    // Clicking Save links leaves the field, so the typed words are kept and saved with the catalogue.
    await label.fill('Still editing');
    await page.getByRole('button', { name: 'Save links' }).click();
    await expect(page.getByText('Saved. Publish the site for readers to see these links.')).toBeVisible();
    await expect(label).toHaveValue('Still editing');
    await label.press('Escape');
    await expect(label).toHaveValue('Still editing');
    await page.reload();
    await expect(page.locator('.link-editor-preview').getByRole('link', { name: /Roadmap/ })).toHaveAttribute('href', '/roadmap/');
    const saved = JSON.parse(await readFile(join(root, 'data/links.json'), 'utf8'));
    assertHas(saved, 'the-offer', 'roadmap');
    expect(saved.links['the-offer'].find(link => link.id === 'to:the-job').label).toBe('Still editing');
    await expect(label).toHaveValue('Still editing');
    expect(saved.sitemapPages).toEqual(JSON.parse(original.toString()).sitemapPages);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    if (info.project.name === 'phone') {
      const box = await page.getByRole('button', { name: 'Save links' }).boundingBox();
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
    expect(errors).toEqual([]);
  } finally {
    try { process.kill(-child.pid, 'SIGTERM'); } catch { child.kill('SIGTERM'); }
  }
});

function assertHas(graph, fromId, toId) {
  if (!graph.links[fromId].some(link => link.toId === toId)) throw new Error(`${fromId} does not link to ${toId}`);
}

test('a late Save links response preserves the next label until it is saved', async ({ page }) => {
  const root = await mkdtemp(join(tmpdir(), 'site-links-'));
  const file = join(root, 'data/links.json');
  await mkdir(join(root, 'data'));
  await writeFile(file, await readFile(new URL('data/links.json', repo)));
  const storedLabel = async () => JSON.parse(await readFile(file, 'utf8')).links['the-offer'].find(link => link.id === 'to:the-job').label;
  const { child, ready } = await start(root);
  try {
    const base = await ready;
    await page.goto(base + '/?page=the-offer');
    const label = page.getByRole('textbox', { name: 'Words on the link to The job', exact: true });
    const preview = page.locator('.link-editor-preview a[href="/stories/the-job/"] .related-link-title');
    const saveLinks = page.getByRole('button', { name: 'Save links' });
    await label.fill('First label');
    await label.press('Enter');
    const release = Promise.withResolvers();
    await page.route('**/api/links', async route => {
      const response = await route.fetch();
      await release.promise;
      await route.fulfill({ response });
    }, { times: 1 });
    await saveLinks.click();
    try {
      await expect(saveLinks).toBeDisabled();
      await label.fill('Newer label');
      await label.press('Enter');
      await expect(preview).toHaveText('Newer label');
    } finally { release.resolve(); }
    await expect(saveLinks).toBeEnabled();
    await expect(label).toHaveValue('Newer label');
    await expect(preview).toHaveText('Newer label');
    await expect(page.getByText('You have unsaved changes. Select Save links to keep them.')).toBeVisible();
    expect(await storedLabel()).toBe('First label');
    await saveLinks.click();
    const saved = page.getByText('Saved. Publish the site for readers to see these links.');
    await expect(saved).toBeVisible();
    expect(await storedLabel()).toBe('Newer label');
    await label.press('Enter');
    await label.fill('  Newer label  ');
    await label.press('Enter');
    await expect(label).toHaveValue('Newer label');
    await expect(label).toBeFocused();
    const empty = page.getByRole('textbox', { name: 'Words on the link to The shipment', exact: true });
    await empty.fill('   ');
    await empty.press('Enter');
    await expect(empty).toHaveValue('');
    await expect(saved).toBeVisible();
    await page.reload();
    await expect(label).toHaveValue('Newer label');
    await expect(preview).toHaveText('Newer label');
    const fail = Promise.withResolvers();
    await page.route('**/api/links', async route => {
      await fail.promise;
      await route.fulfill({ status: 503, body: 'Storage unavailable.' });
    }, { times: 1 });
    await saveLinks.click();
    try {
      await expect(saveLinks).toBeDisabled();
      await label.fill('Last edit');
      await label.press('Enter');
      await expect(preview).toHaveText('Last edit');
    } finally { fail.resolve(); }
    await expect(page.getByText('Storage unavailable. You have unsaved changes. Select Save links to keep them.')).toBeVisible();
    await expect(label).toBeFocused();
    await saveLinks.click();
    await expect(saved).toBeVisible();
    expect(await storedLabel()).toBe('Last edit');
  } finally {
    try { process.kill(-child.pid, 'SIGTERM'); } catch { child.kill('SIGTERM'); }
  }
});

test('moving the link to either end keeps keyboard focus on that link', async ({ page }) => {
  const root = await mkdtemp(join(tmpdir(), 'site-links-'));
  await mkdir(join(root, 'data'));
  await writeFile(join(root, 'data/links.json'), await readFile(new URL('data/links.json', repo)));
  const { child, ready } = await start(root);
  try {
    await page.goto(await ready + '/?page=the-offer');
    const rows = page.locator('.link-editor-list > li');
    const row = rows.filter({ has: page.getByRole('link', { name: 'The shipment', exact: true }) });
    const up = row.getByRole('button', { name: 'Move up' });
    const down = row.getByRole('button', { name: 'Move down' });
    await up.press('Enter');
    await expect(down).toBeFocused();
    const count = await rows.count();
    for (let i = 1; i < count; i++) await down.press('Enter');
    await expect(up).toBeFocused();
  } finally {
    try { process.kill(-child.pid, 'SIGTERM'); } catch { child.kill('SIGTERM'); }
  }
});

test('a rejected field save restores focus, explains the failure and allows a retry', async ({ page }) => {
  await page.route('https://fields.example.test/', route => route.fulfill({ contentType: 'text/html', body: '<body></body>' }));
  for (const file of ['inline-field.mjs', 'inline-save.mjs']) {
    const body = await readFile(new URL('commercial/src/scripts/' + file, repo), 'utf8');
    await page.route('https://fields.example.test/' + file, route => route.fulfill({ contentType: 'text/javascript', body }));
  }
  await page.goto('https://fields.example.test/');
  await page.addScriptTag({ type: 'module', content: `
    import { inlineSaveField } from './inline-save.mjs';
    let first = true;
    const editor = inlineSaveField({
      id: 'label', label: 'Label',
      async onSave(value) {
        if (first) { first = false; throw new Error('test failure'); }
        return value;
      },
    });
    document.body.append(editor.field);
  ` });
  const input = page.getByLabel('Label');
  await input.fill('My text');
  await input.press('Enter');
  await expect(page.getByRole('alert')).toHaveText('Could not save. Try again.');
  await expect(input).toHaveValue('My text');
  await expect(input).toBeFocused();
  await input.press('Enter');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(input).toHaveAttribute('data-saved-value', 'My text');
});

test('homepage content saves, survives reload and rejects an older tab without losing newer edits', async ({ page, context }, info) => {
  const root = await mkdtemp(join(tmpdir(), 'site-cta-'));
  await mkdir(join(root, 'data'));
  for (const file of ['data/links.json', 'data/site-content.json', 'index.html']) {
    await writeFile(join(root, file), await readFile(new URL(file, repo)));
  }
  const { child, ready } = await start(root);
  try {
    const base = await ready;
    await page.goto(base);
    await expect(page.getByLabel('Heading', { exact: true })).toBeVisible();
    const olderTab = await context.newPage();
    await olderTab.goto(base);
    await expect(olderTab.getByLabel('Heading', { exact: true })).toBeVisible();
    await page.getByLabel('Heading', { exact: true }).fill('Keep the newest heading');
    await page.getByRole('button', { name: 'Save homepage CTA' }).click();
    await expect(page.getByText('Saved. Homepage CTA updated in index.html.')).toBeVisible();
    const savedScreenshot = info.outputPath('cta-saved.png');
    await page.locator('section').first().screenshot({ path: savedScreenshot });
    await info.attach('Saved homepage content', { path: savedScreenshot, contentType: 'image/png' });
    await olderTab.getByLabel('Heading', { exact: true }).fill('Stale heading');
    await olderTab.getByRole('button', { name: 'Save homepage CTA' }).click();
    await expect(olderTab.getByText('Someone else changed this content. Reload the page before saving again.')).toBeVisible();
    await expect(olderTab.getByRole('button', { name: 'Save homepage CTA' })).toBeEnabled();
    const conflictScreenshot = info.outputPath('cta-conflict.png');
    await olderTab.locator('section').first().screenshot({ path: conflictScreenshot });
    await info.attach('Older edit rejected', { path: conflictScreenshot, contentType: 'image/png' });
    await olderTab.reload();
    await expect(olderTab.getByLabel('Heading', { exact: true })).toHaveValue('Keep the newest heading');
    await olderTab.getByLabel('Primary button href (mailto or URL)', { exact: true }).fill('javascript:alert(1)');
    await olderTab.getByRole('button', { name: 'Save homepage CTA' }).click();
    await expect(olderTab.getByText('Use a page link, https, http, mailto or tel URL for each button.')).toBeVisible();
    await expect(olderTab.getByRole('button', { name: 'Save homepage CTA' })).toBeEnabled();
    const saved = JSON.parse(await readFile(join(root, 'data/site-content.json'), 'utf8'));
    expect(saved.homepageCta.heading).toBe('Keep the newest heading');
    expect(saved.homepageCta.primaryHref).toBe('/contact/#book-demo');
    expect(await readFile(join(root, 'index.html'), 'utf8')).toContain('Keep the newest heading');
    await olderTab.close();
    await page.route('**/api/site-content', route => route.fulfill({ status: 503, body: 'Unavailable' }));
    await page.reload();
    await expect(page.getByRole('alert')).toHaveText('Homepage content could not be loaded.');
    await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  } finally {
    try { process.kill(-child.pid, 'SIGTERM'); } catch { child.kill('SIGTERM'); }
  }
});
