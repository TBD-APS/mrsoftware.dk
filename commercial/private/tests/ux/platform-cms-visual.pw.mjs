import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';

const origin = 'http://127.0.0.1:48231';
const pagePath = '/backoffice/cms/platform/';
const context = { catalogueVersion: 'a'.repeat(64), installationId: 'fixture' };
const fields = [
  ['cms_jdkypb8x', 'Hero heading', 'Spar tid', 'Save time'],
  ['cms_rynpf8hf', 'Hero emphasis', 'med software.', 'with software.'],
  ['cms_576fhrpp', 'Hero intro', 'Introduktion', 'Introduction'],
  ['cms_yatv9vd9', 'Hero demo button label', 'Book demo', 'Request a walkthrough'],
  ['cms_kjr9aq8k', 'Mini demo label', 'Prøv demo', 'Try the quick walkthrough'],
  ['cms_23456789', 'Other field', 'Behold mig', 'Keep me'],
].map(([id, label, da, en]) => ({ id, label, kind: 'plain', maxLength: 100, defaults: { da: { text: da }, en: { text: en } } }));

async function serveEditor(page, { missingField = false, initialDraft } = {}) {
  const calls = [];
  let draft = initialDraft, version = initialDraft ? 'previous-draft' : null;
  await page.route(origin + '/**', async route => {
    const { pathname } = new URL(route.request().url());
    const prefix = '/api/cms/platform/';
    if (pathname.startsWith(prefix)) {
      const operation = pathname.slice(prefix.length), input = route.request().postDataJSON();
      calls.push(operation);
      if (operation === 'open') return route.fulfill({ json: { domain: 'mrsoftware.dk', context, canEdit: true,
        record: { catalogueVersion: context.catalogueVersion, fields: missingField ? fields.slice(1) : fields, version, draft } } });
      if (operation === 'draft') {
        expect(input.expectedVersion).toBe(version);
        draft = { content: input.content };
        version = 'fixture-draft';
        return route.fulfill({ json: { revision: version, version } });
      }
      if (operation === 'preview') return route.fulfill({ json: { locales: [] } });
      return route.fulfill({ status: 404 });
    }
    const asset = pathname === pagePath ? pagePath + 'index.html' : pathname;
    if (!/^\/_astro\/[\w.-]+\.(?:m?js|css)$/.test(asset) && !/^\/assets\/fonts\/[\w.-]+\.woff2$/.test(asset) &&
        asset !== pagePath + 'index.html') return route.fulfill({ status: 404 });
    const body = await readFile(new URL('../../../../.commercial-dist' + asset, import.meta.url));
    const contentType = asset.endsWith('.html') ? 'text/html' : asset.endsWith('.css') ? 'text/css' :
      asset.endsWith('.woff2') ? 'font/woff2' : 'text/javascript';
    return route.fulfill({ body, contentType });
  });
  return { calls, draft: () => draft };
}

test('the private hero edits both locales on the same draft and keeps non-hero fields', async ({ page }) => {
  const fixture = await serveEditor(page);
  await page.goto(origin + pagePath);
  await page.getByRole('button', { name: 'Redigér i preview' }).click();
  const hero = page.locator('#cms-visual-hero');
  const heading = hero.getByRole('button', { name: 'Hero heading: Spar tid' });
  await expect(heading).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(heading).toHaveCSS('padding-top', '0px');
  await expect(heading).toHaveCSS('border-top-width', '0px');
  await heading.click();
  const edit = page.locator('#cms-visual-field').getByRole('textbox');
  await expect(edit).toBeFocused();
  await edit.fill('Spar <b>mere</b> tid');
  await expect(hero).toContainText('Spar <b>mere</b> tid');
  await expect(hero.locator('b')).toHaveCount(0);
  await page.getByLabel('Sprog').selectOption('en');
  await hero.getByRole('button', { name: 'Hero demo button label: Request a walkthrough' }).press('Enter');
  await edit.fill('See the pilot');
  expect(fixture.calls).toEqual(['open']);
  await page.getByRole('button', { name: 'Gem og se kladde' }).click();
  await expect(page.getByRole('status')).toHaveText('Kladden er gemt. Intet er udgivet.');
  expect(fixture.draft().content.da.fields.cms_23456789.text).toBe('Behold mig');
  expect(fixture.draft().content.en.fields.cms_yatv9vd9.text).toBe('See the pilot');
  expect(fixture.calls).toEqual(['open', 'draft', 'preview']);
  await page.reload();
  await page.getByRole('button', { name: 'Redigér i preview' }).click();
  await expect(hero).toContainText('Spar <b>mere</b> tid');
  await page.getByLabel('Sprog').selectOption('en');
  await expect(hero).toContainText('See the pilot');
  await page.getByRole('button', { name: 'Vis alle felter' }).click();
  await expect(page.locator('#en-cms_yatv9vd9')).toHaveValue('See the pilot');
});

test('the current list stays usable when a hero field is not in the catalogue', async ({ page }) => {
  await serveEditor(page, { missingField: true });
  await page.goto(origin + pagePath);
  await expect(page.getByRole('button', { name: 'Gem og se kladde' })).toBeVisible();
  await expect(page.locator('#cms-visual-toggle')).toBeHidden();
  await expect(page.locator('#da-cms_23456789')).toBeVisible();
});

test('opening a draft from another catalogue keeps its version but not its obsolete text', async ({ page }) => {
  const fixture = await serveEditor(page, { initialDraft: { content: {
    schemaVersion: 'v2',
    catalogueVersion: 'b'.repeat(64),
    da: { fields: { cms_jdkypb8x: { kind: 'plain', text: 'Tidligere overskrift' } } },
    en: { fields: { cms_3456789a: { kind: 'plain', text: 'Retired field' } } },
  } } });
  await page.goto(origin + pagePath);
  await page.getByRole('button', { name: 'Redigér i preview' }).click();
  const hero = page.locator('#cms-visual-hero');
  await hero.getByRole('button', { name: 'Hero heading: Spar tid' }).click();
  await page.locator('#cms-visual-field').getByRole('textbox').fill('Ny overskrift');
  await page.getByRole('button', { name: 'Gem og se kladde' }).click();
  await expect(page.getByRole('status')).toHaveText('Kladden er gemt. Intet er udgivet.');
  expect(fixture.draft().content.catalogueVersion).toBe(context.catalogueVersion);
  expect(fixture.draft().content.da.fields.cms_jdkypb8x.text).toBe('Ny overskrift');
  expect(fixture.draft().content.en.fields.cms_3456789a).toBeUndefined();
});
