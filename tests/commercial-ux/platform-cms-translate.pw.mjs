import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import { startCommercialSite } from '../helpers/commercial-http.mjs';
import { buildAzureHomeCatalogue } from '../../tools/platform-azure-home-catalogue.mjs';
import { fakeAuthy, platformFixture, settings } from '../helpers/platform-cms-fixture.mjs';

const source = JSON.parse(await readFile(new URL('../../tools/azure-homepage-content.json', import.meta.url), 'utf8'));
const homepage = buildAzureHomeCatalogue(source).documents['home-page'].fields;
const heading = homepage.find(field => field.label === 'Intro · Overskrift');

// The real site and its Platform CMS origin; only the CMS behind it is a fixture.
// specs: null opens the fixture's one-field catalogue.
async function editor(context, page, { specs = homepage, translate } = {}) {
  const platform = platformFixture(specs);
  const asked = [];
  const fetcher = async (url, request) => {
    if (url.pathname.split('/').at(-1) !== 'translate') return platform.fetcher(url, request);
    const input = JSON.parse(request.body);
    asked.push(input);
    return translate(input);
  };
  const app = await startCommercialSite({ platformCms: { authy: fakeAuthy, fetcher }, bindings: settings });
  await context.addCookies([{ name: '__Host-mr-platform-cms', value: 'cms-fixture-token', url: app.privateBase.replace('http:', 'https:'), secure: true, httpOnly: true }]);
  await page.goto(app.privateBase + 'backoffice/cms/platform/');
  await expect(page.locator('#cms-site')).toBeVisible();
  return { app, platform, asked };
}

const field = (page, language, label) => page.getByRole('group', { name: language }).getByLabel(label, { exact: true });

test('the owner fills the English homepage text from the Danish with Argos, then saves it as usual', async ({ context, page }) => {
  let answer;
  const answered = new Promise(resolve => { answer = resolve; });
  const { app, platform, asked } = await editor(context, page, { translate: async input => {
    await answered;
    return Response.json({ from: 'da', to: 'en', translations: input.texts.map(text => 'EN ' + text) });
  } });
  try {
    const button = page.getByRole('button', { name: 'Oversæt til engelsk' });
    await expect(button).toBeVisible();
    const box = await button.boundingBox();
    expect(box).not.toBeNull();
    expect(box.height).toBeGreaterThanOrEqual(24);
    await button.click();
    await expect(page.locator('#cms-status')).toHaveText('Oversætter til engelsk… Første gang kan det tage op til et minut.');
    await expect(field(page, 'Dansk', heading.label)).toBeDisabled();
    await expect(button).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Gem og se kladde' })).toBeDisabled();
    await expect(page.locator('#cms-draft')).toHaveAttribute('aria-busy', 'true');
    answer();
    const english = field(page, 'English', heading.label);
    await expect(english).toHaveValue('EN ' + heading.defaults.da.text);
    await expect(page.locator('#cms-status')).toHaveText('Oversat. Læs den engelske tekst igennem, og gem kladden.');
    await expect(page.locator('#cms-status')).toBeInViewport();
    await expect(field(page, 'Dansk', heading.label)).toBeEnabled();
    await expect(button).toBeEnabled();
    await expect(page.locator('#cms-draft')).not.toHaveAttribute('aria-busy');
    // The preview shows English, and the changed fields wait for the owner's own Save.
    await expect(page.locator('#cms-visual-lang')).toHaveValue('en');
    await expect(page.getByRole('group', { name: 'English' }).locator('.inline-field[data-dirty="true"]')).toHaveCount(homepage.length);
    expect(asked).toEqual([{ from: 'da', to: 'en', texts: homepage.map(spec => spec.defaults.da.text) }]);
    expect(platform.calls.some(call => call.operation === 'draft')).toBe(false);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

    await page.getByRole('button', { name: 'Gem og se kladde' }).click();
    await expect(page.locator('#cms-status')).toHaveText('Kladden er gemt. Intet er udgivet.');
    const drafts = platform.calls.filter(call => call.operation === 'draft');
    expect(drafts).toHaveLength(1);
    expect(drafts[0].input.content.en.fields[heading.id].text).toBe('EN ' + heading.defaults.da.text);
    expect(drafts[0].input.content.da.fields[heading.id].text).toBe(heading.defaults.da.text);
  } finally { await app.close(); }
});

test('a slow Argos ends the busy state and leaves the English text as it was', async ({ context, page }) => {
  const { app, platform } = await editor(context, page, { translate: () =>
    Response.json({ error: { code: 'translation_timeout' } }, { status: 504 }) });
  try {
    await page.getByRole('button', { name: 'Oversæt til engelsk' }).click();
    await expect(page.locator('#cms-error')).toHaveText('Oversættelsen tog for lang tid. Prøv igen.');
    await expect(page.locator('#cms-error')).toBeInViewport();
    await expect(field(page, 'English', heading.label)).toHaveValue(heading.defaults.en.text);
    await expect(field(page, 'Dansk', heading.label)).toBeEnabled();
    await expect(page.getByRole('button', { name: 'Oversæt til engelsk' })).toBeEnabled();
    await expect(page.getByRole('button', { name: 'Gem og se kladde' })).toBeEnabled();
    await expect(page.locator('#cms-draft')).not.toHaveAttribute('aria-busy');
    expect(platform.calls.some(call => call.operation === 'draft')).toBe(false);
  } finally { await app.close(); }
});

test('a translate request that never answers unlocks the editor after its own wait', async ({ context, page }) => {
  await page.clock.install();
  await page.route('**/api/cms/platform/translate', () => new Promise(() => {}));
  const { app } = await editor(context, page, { translate: () => { throw new Error('The browser never sends this request on.'); } });
  try {
    await page.getByRole('button', { name: 'Oversæt til engelsk' }).click();
    await expect(field(page, 'Dansk', heading.label)).toBeDisabled();
    await page.clock.fastForward(104_000);
    await expect(field(page, 'Dansk', heading.label)).toBeDisabled();
    await page.clock.fastForward(2_000);
    await expect(page.locator('#cms-error')).toHaveText('Oversættelsen tog for lang tid. Prøv igen.');
    await expect(field(page, 'Dansk', heading.label)).toBeEnabled();
    await expect(field(page, 'English', heading.label)).toHaveValue(heading.defaults.en.text);
    await expect(page.getByRole('button', { name: 'Oversæt til engelsk' })).toBeEnabled();
    await expect(page.locator('#cms-draft')).not.toHaveAttribute('aria-busy');
  } finally { await app.close(); }
});

test('empty Danish text asks for Danish first, and a long answer is flagged before saving', async ({ context, page }) => {
  const { app, asked } = await editor(context, page, { specs: null, translate: () =>
    Response.json({ from: 'da', to: 'en', translations: ['x'.repeat(101)] }) });
  try {
    const danish = field(page, 'Dansk', 'Overskrift');
    const button = page.getByRole('button', { name: 'Oversæt til engelsk' });
    await danish.fill('');
    await button.click();
    await expect(page.locator('#cms-error')).toHaveText('Skriv den danske tekst først.');
    expect(asked).toHaveLength(0);
    await danish.fill('En meget lang overskrift');
    await button.click();
    await expect(field(page, 'English', 'Overskrift')).toHaveValue('x'.repeat(101));
    await expect(page.locator('#cms-error')).toBeHidden();
    await expect(page.locator('#cms-status')).toHaveText(
      'Oversat, men den engelske tekst i “Overskrift” er længere end feltet tillader. Gør den kortere, før du gemmer.');
    expect(asked).toEqual([{ from: 'da', to: 'en', texts: ['En meget lang overskrift'] }]);
  } finally { await app.close(); }
});
