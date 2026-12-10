import { test, expect } from '@playwright/test';
import { startCommercialSite } from '../helpers/commercial-http.mjs';
import { fakeAuthy, platformFixture, settings, target } from '../helpers/platform-cms-fixture.mjs';

test('Platform CMS edits both locales on the bound installation and leaves publishing unavailable', async ({ context, page }) => {
  const platform = platformFixture();
  const app = await startCommercialSite({ platformCms: { authy: fakeAuthy, fetcher: platform.fetcher }, bindings: settings });
  try {
    await context.addCookies([{ name: '__Host-mr-platform-cms', value: 'cms-fixture-token', url: app.privateBase.replace('http:', 'https:'), secure: true, httpOnly: true }]);
    await page.goto(app.privateBase + 'backoffice/cms/platform/');
    await expect(page.getByRole('heading', { name: 'Redigér forsiden' })).toBeVisible();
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
