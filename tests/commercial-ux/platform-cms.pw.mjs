import { test, expect } from '@playwright/test';
import { startCommercialSite } from '../helpers/commercial-http.mjs';
import { fakeAuthy, platformFixture, settings, target } from '../helpers/platform-cms-fixture.mjs';

test('Platform CMS edits both locales on the bound installation and leaves publishing unavailable', async ({ context, page }) => {
  const platform = platformFixture();
  const app = await startCommercialSite({ platformCms: { authy: fakeAuthy, fetcher: platform.fetcher }, bindings: settings });
  try {
    await context.addCookies([{ name: '__Host-mr-platform-cms', value: 'cms-fixture-token', url: app.privateBase.replace('http:', 'https:'), secure: true, httpOnly: true }]);
    await page.goto(app.privateBase + 'backoffice/cms/platform/');
    await expect(page.getByRole('heading', { name: 'Redigér webstedet' })).toBeVisible();
    await expect(page.getByLabel('Side')).toBeVisible();
    await expect(page.locator('#cms-site')).toContainText(target.installationId);
    await page.getByRole('group', { name: 'Dansk' }).getByLabel('Overskrift').fill('Forside til kladden');
    await page.getByRole('group', { name: 'English' }).getByLabel('Overskrift').fill('Draft homepage');
    await page.getByRole('button', { name: 'Gem og se kladde' }).click();
    await expect(page.getByRole('status')).toHaveText('Kladden er gemt. Intet er udgivet.');
    const preview = page.getByRole('region', { name: 'Forhåndsvisning' });
    await expect(preview).toContainText('Forside til kladden');
    await expect(preview).toContainText('Draft homepage');
    await expect(page.getByRole('button', { name: /udgiv|publish/i })).toHaveCount(0);
    const drafts = platform.calls.filter(call => call.operation === 'draft');
    expect(drafts).toHaveLength(1);
    expect(drafts[0].input.target).toEqual(target);
    expect(platform.calls.some(call => call.operation === 'publish')).toBe(false);
  } finally { await app.close(); }
});

test('each field edits in place: Escape reverts, the field Save commits the draft', async ({ context, page }) => {
  const platform = platformFixture();
  const app = await startCommercialSite({ platformCms: { authy: fakeAuthy, fetcher: platform.fetcher }, bindings: settings });
  try {
    await context.addCookies([{ name: '__Host-mr-platform-cms', value: 'cms-fixture-token', url: app.privateBase.replace('http:', 'https:'), secure: true, httpOnly: true }]);
    await page.goto(app.privateBase + 'backoffice/cms/platform/');
    const dansk = page.getByRole('group', { name: 'Dansk' });
    const overskrift = dansk.getByLabel('Overskrift');
    const original = await overskrift.inputValue();
    // Escape reverts the field to its saved value.
    await overskrift.fill('En midlertidig tekst');
    await overskrift.press('Escape');
    await expect(overskrift).toHaveValue(original);
    // The field's own Save, shown once its text changes, commits the whole draft.
    const field = dansk.locator('.inline-field').first();
    await overskrift.fill('Forside gemt fra feltet');
    await field.getByRole('button', { name: 'Gem', exact: true }).click();
    await expect(page.getByRole('status')).toHaveText('Kladden er gemt. Intet er udgivet.');
    // The saved value is the new point Escape returns to.
    await overskrift.fill('Endnu en omskrivning');
    await overskrift.press('Escape');
    await expect(overskrift).toHaveValue('Forside gemt fra feltet');
    expect(platform.calls.filter(call => call.operation === 'draft')).toHaveLength(1);
  } finally { await app.close(); }
});

test('text typed while the draft saves stays unsaved', async ({ context, page }) => {
  const platform = platformFixture();
  const app = await startCommercialSite({ platformCms: { authy: fakeAuthy, fetcher: platform.fetcher }, bindings: settings });
  try {
    await context.addCookies([{ name: '__Host-mr-platform-cms', value: 'cms-fixture-token', url: app.privateBase.replace('http:', 'https:'), secure: true, httpOnly: true }]);
    let release;
    const held = new Promise(resolve => { release = resolve; });
    await page.route('**/api/cms/platform/draft', async route => { await held; await route.continue(); });
    await page.goto(app.privateBase + 'backoffice/cms/platform/');
    const dansk = page.getByRole('group', { name: 'Dansk' });
    const overskrift = dansk.getByLabel('Overskrift');
    await overskrift.fill('Gemt tekst');
    await page.getByRole('button', { name: 'Gem og se kladde' }).click();
    await overskrift.fill('Skrevet under gemningen');
    release();
    await expect(page.getByRole('status')).toHaveText('Kladden er gemt. Intet er udgivet.');
    await expect(dansk.locator('.inline-field').first()).toHaveAttribute('data-dirty', 'true');
    await overskrift.press('Escape');
    await expect(overskrift).toHaveValue('Gemt tekst');
  } finally { await app.close(); }
});

test('a stored draft is the saved point even when its preview fails', async ({ context, page }) => {
  const platform = platformFixture();
  const app = await startCommercialSite({ platformCms: { authy: fakeAuthy, fetcher: platform.fetcher }, bindings: settings });
  try {
    await context.addCookies([{ name: '__Host-mr-platform-cms', value: 'cms-fixture-token', url: app.privateBase.replace('http:', 'https:'), secure: true, httpOnly: true }]);
    let previews = 0;
    await page.route('**/api/cms/platform/preview', route => { previews += 1; return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'platform_unavailable' } }) }); });
    await page.goto(app.privateBase + 'backoffice/cms/platform/');
    const dansk = page.getByRole('group', { name: 'Dansk' });
    const overskrift = dansk.getByLabel('Overskrift');
    await overskrift.fill('Gemt før forhåndsvisningen');
    await page.getByRole('button', { name: 'Gem og se kladde' }).click();
    await expect.poll(() => platform.calls.filter(call => call.operation === 'draft').length).toBe(1);
    // The preview was asked for and failed, and the page says so.
    await expect(page.getByRole('alert')).toHaveText('Kunne ikke hente eller gemme kladden. Prøv igen om lidt.');
    expect(previews).toBe(1);
    await expect(page.locator('#cms-preview')).toBeHidden();
    await expect(dansk.locator('.inline-field').first()).toHaveAttribute('data-dirty', 'false');
    await overskrift.press('Escape');
    await expect(overskrift).toHaveValue('Gemt før forhåndsvisningen');
  } finally { await app.close(); }
});

test('a failed attempt to start a save does not leave the editor busy', async ({ context, page }) => {
  const platform = platformFixture();
  const app = await startCommercialSite({ platformCms: { authy: fakeAuthy, fetcher: platform.fetcher }, bindings: settings });
  try {
    await context.addCookies([{ name: '__Host-mr-platform-cms', value: 'cms-fixture-token', url: app.privateBase.replace('http:', 'https:'), secure: true, httpOnly: true }]);
    await page.goto(app.privateBase + 'backoffice/cms/platform/');
    const save = page.getByRole('button', { name: 'Gem og se kladde' });
    await expect(save).toBeVisible();
    await page.evaluate(() => { crypto.randomUUID = () => { throw Error('fixture: UUID unavailable'); }; });
    await save.click();
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(save).toBeEnabled();
    await expect(page.getByRole('status')).toHaveText('');
    expect(platform.calls.some(call => call.operation === 'draft')).toBe(false);
  } finally { await app.close(); }
});

test.describe('when JavaScript is disabled', () => {
  test.use({ javaScriptEnabled: false });
  test('shows an honest fallback rather than a loading message', async ({ context, page }) => {
    const platform = platformFixture();
    const app = await startCommercialSite({ platformCms: { authy: fakeAuthy, fetcher: platform.fetcher }, bindings: settings });
    try {
      await context.addCookies([{ name: '__Host-mr-platform-cms', value: 'cms-fixture-token', url: app.privateBase.replace('http:', 'https:'), secure: true, httpOnly: true }]);
      await page.goto(app.privateBase + 'backoffice/cms/platform/');
      await expect(page.getByText('Slå JavaScript til for at åbne kladden.')).toBeVisible();
      await expect(page.getByText('Henter webstedets felter…')).toBeHidden();
      await expect(page.getByRole('button', { name: 'Gem og se kladde' })).toHaveCount(0);
    } finally { await app.close(); }
  });
});
