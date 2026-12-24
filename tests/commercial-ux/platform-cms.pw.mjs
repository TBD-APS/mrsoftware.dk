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
    await expect(page.locator('#cms-page')).toBeVisible();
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
    expect(drafts[0].input.document).toBe('home-page');
  } finally { await app.close(); }
});

for (const failure of ['gateway', 'connection']) {
  test(`opening the draft recovers from a transient ${failure} failure`, async ({ context, page }) => {
    const platform = platformFixture();
    const app = await startCommercialSite({ platformCms: { authy: fakeAuthy, fetcher: platform.fetcher }, bindings: settings });
    try {
      await context.addCookies([{ name: '__Host-mr-platform-cms', value: 'cms-fixture-token', url: app.privateBase.replace('http:', 'https:'), secure: true, httpOnly: true }]);
      let calls = 0;
      await page.route('**/api/cms/platform/open', async route => {
        if (++calls !== 1) return route.continue();
        if (failure === 'gateway') return route.fulfill({ status: 503, contentType: 'text/html', body: 'Temporarily unavailable' });
        return route.abort('failed');
      });
      await page.goto(app.privateBase + 'backoffice/cms/platform/');
      await expect(page.locator('#cms-site')).toBeVisible();
      await expect(page.getByRole('alert')).toBeHidden();
      expect(calls).toBe(2);
      expect(platform.calls.filter(call => call.operation === 'draft')).toHaveLength(0);
    } finally { await app.close(); }
  });
}

const starting = 'Editoren starter op. Det tager som regel under et minut.';

test('opening the draft waits for a stopped Platform CMS to start', async ({ context, page }) => {
  const platform = platformFixture();
  const app = await startCommercialSite({ platformCms: { authy: fakeAuthy, fetcher: platform.fetcher }, bindings: settings });
  try {
    await context.addCookies([{ name: '__Host-mr-platform-cms', value: 'cms-fixture-token', url: app.privateBase.replace('http:', 'https:'), secure: true, httpOnly: true }]);
    await page.clock.install();
    let calls = 0;
    // A stopped CMS needs about half a minute, so the origin answers 503 four times before the draft arrives.
    await page.route('**/api/cms/platform/open', route => ++calls <= 4
      ? route.fulfill({ status: 503, json: { error: { code: 'platform_unavailable' } } }) : route.continue());
    await page.goto(app.privateBase + 'backoffice/cms/platform/');
    await expect(page.locator('#cms-status')).toHaveText(starting);
    await expect(page.locator('#main')).toHaveAttribute('aria-busy', 'true');
    await expect(page.getByRole('alert')).toBeHidden();
    await expect.poll(async () => { await page.clock.fastForward(5_000); return calls; }, { intervals: [50] }).toBe(5);
    await expect(page.locator('#cms-site')).toBeVisible();
    await expect(page.locator('#cms-status')).not.toHaveText(starting);
    await expect(page.getByRole('alert')).toBeHidden();
    await expect(page.locator('#main')).toHaveAttribute('aria-busy', 'false');
    expect(platform.calls.filter(call => call.operation === 'draft')).toHaveLength(0);
  } finally { await app.close(); }
});

test('a failed connection gets one quick retry, not the wait for a starting CMS', async ({ context, page }) => {
  const platform = platformFixture();
  const app = await startCommercialSite({ platformCms: { authy: fakeAuthy, fetcher: platform.fetcher }, bindings: settings });
  try {
    await context.addCookies([{ name: '__Host-mr-platform-cms', value: 'cms-fixture-token', url: app.privateBase.replace('http:', 'https:'), secure: true, httpOnly: true }]);
    let calls = 0;
    // A blocked redirect ends the same way in the browser, so it must not keep the owner waiting.
    await page.route('**/api/cms/platform/open', route => { calls += 1; return route.abort('failed'); });
    await page.goto(app.privateBase + 'backoffice/cms/platform/');
    await expect(page.getByRole('alert')).toContainText('Kunne ikke hente kladden');
    await expect(page.locator('#cms-status')).not.toHaveText(starting);
    await expect(page.locator('#main')).toHaveAttribute('aria-busy', 'false');
    expect(calls).toBe(2);
  } finally { await app.close(); }
});

test('the draft editor neither retries a forbidden open nor waits forever for a stopped Platform CMS', async ({ context, page }) => {
  const platform = platformFixture();
  const app = await startCommercialSite({ platformCms: { authy: fakeAuthy, fetcher: platform.fetcher }, bindings: settings });
  try {
    await context.addCookies([{ name: '__Host-mr-platform-cms', value: 'cms-fixture-token', url: app.privateBase.replace('http:', 'https:'), secure: true, httpOnly: true }]);
    await page.clock.install();
    let calls = 0;
    let status = 403;
    await page.route('**/api/cms/platform/open', route => {
      calls += 1;
      return route.fulfill({ status, json: { error: { code: status === 403 ? 'forbidden' : 'platform_unavailable' } } });
    });
    await page.goto(app.privateBase + 'backoffice/cms/platform/');
    await expect(page.getByRole('alert')).toContainText('Din konto kan ikke redigere');
    expect(calls).toBe(1);
    status = 503;
    calls = 0;
    await page.reload();
    await expect(page.locator('#cms-status')).toHaveText(starting);
    let waited = 0;
    await expect.poll(async () => {
      await page.clock.fastForward(2_000);
      waited += 2_000;
      return page.getByRole('alert').isVisible();
    }, { intervals: [50], timeout: 30_000 }).toBe(true);
    // The old editor gave up after one more try; this one waits most of 90 seconds, then still ends.
    expect(waited).toBeGreaterThanOrEqual(60_000);
    expect(calls).toBeGreaterThanOrEqual(5);
    expect(calls).toBeLessThanOrEqual(21);
    await expect(page.getByRole('alert')).toContainText('Kunne ikke hente kladden');
    await expect(page.locator('#main')).toHaveAttribute('aria-busy', 'false');
    await expect(page.getByRole('button', { name: 'Gem og se kladde' })).toBeHidden();
  } finally { await app.close(); }
});

test('a slower open does not replace the page selected afterwards', async ({ context, page }) => {
  const platform = platformFixture();
  const app = await startCommercialSite({ platformCms: { authy: fakeAuthy, fetcher: platform.fetcher }, bindings: settings });
  let releaseHome;
  const homeHeld = new Promise(resolve => { releaseHome = resolve; });
  let homeArrived;
  const homeSeen = new Promise(resolve => { homeArrived = resolve; });
  await page.route('**/api/cms/platform/open', async route => {
    const documentName = route.request().postDataJSON()?.document;
    if (documentName === 'home-page') {
      homeArrived();
      await homeHeld;
    }
    await route.continue();
  });
  try {
    await context.addCookies([{ name: '__Host-mr-platform-cms', value: 'cms-fixture-token', url: app.privateBase.replace('http:', 'https:'), secure: true, httpOnly: true }]);
    const opening = page.goto(app.privateBase + 'backoffice/cms/platform/');
    await homeSeen;
    await page.locator('#cms-page').selectOption('contact-page');
    await expect(page.locator('#cms-site')).toContainText('Kontakt');
    const stale = page.waitForResponse(response => response.url().includes('/api/cms/platform/open') && response.request().postDataJSON()?.document === 'home-page');
    releaseHome();
    await stale;
    await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 0)));
    await expect(page).toHaveURL(/document=contact-page/);
    await expect(page.locator('#cms-page')).toHaveValue('contact-page');
    await expect(page.locator('#cms-site')).toContainText('Kontakt');
    await opening;
    const reads = platform.calls.filter(call => call.operation === 'read').map(call => call.input.document);
    expect(reads).toContain('home-page');
    expect(reads).toContain('contact-page');
    expect(reads.at(-1)).toBe('home-page');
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
      await expect(page.locator('.cms-page-picker')).toBeHidden();
      await expect(page.getByRole('button', { name: 'Gem og se kladde' })).toHaveCount(0);
    } finally { await app.close(); }
  });
});
