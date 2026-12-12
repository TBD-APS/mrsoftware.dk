import { test, expect } from '@playwright/test';
import { startSite } from '../../tools/ux-site.mjs';
import { prepareContext } from './fixtures.mjs';
import { syntheticErrorSnapshot } from './error-snapshot-fixture.mjs';

test('a signed-in reader can open and filter the error overview from the dashboard', async ({ page, context }) => {
  const app = await startSite({ syntheticErrors: syntheticErrorSnapshot() });
  try {
    await prepareContext(context, app.base);
    await page.goto(app.base);
    await page.getByRole('link', { name: 'Fejloversigt' }).click();
    await expect(page).toHaveURL(app.base + '?development=errors');
    const frame = page.frameLocator('#development-frame');
    await expect(frame.getByRole('heading', { name: 'Fejloversigt' })).toBeVisible();
    await expect(frame.getByText('Syntetiske testdata')).toBeVisible();
    await expect(frame.locator('#linear-count')).toHaveText('1');
    await frame.getByText('Se åbne fejlsager').click();
    await expect(frame.locator('#linear-issues li')).toHaveText(['SYNTHETIC-1']);
    await expect(frame.locator('#azure-count')).toHaveText('1');
    await expect(frame.locator('#azure-patterns li')).toHaveCount(1);
    await frame.getByRole('combobox', { name: 'Periode' }).selectOption('7');
    await expect(frame.locator('#azure-count')).toHaveText('2');
    await frame.getByRole('combobox', { name: 'App', exact: true }).selectOption('workslip');
    await expect(frame.locator('#azure-count')).toHaveText('1');
    await frame.getByRole('combobox', { name: 'Sværhedsgrad' }).selectOption('critical');
    await expect(frame.locator('#azure-count')).toHaveText('0');
    await expect(frame.locator('#azure-coverage')).toContainText('The Room og Workslip');
    await expect(frame.locator('#azure-time')).toContainText('Datakilde fra');
    expect(await frame.locator('body').evaluate(body => body.scrollWidth)).toBeLessThanOrEqual(await frame.locator('body').evaluate(body => body.clientWidth));
  } finally { await app.close(); }
});

test('missing source data never displays zero', async ({ page, context }) => {
  const app = await startSite();
  try {
    await prepareContext(context, app.base);
    await page.goto(app.base + '?development=errors');
    const frame = page.frameLocator('#development-frame');
    await expect(frame.getByText('Ikke verificeret', { exact: true })).toHaveCount(2);
    await expect(frame.getByText('Datakildens tidspunkt er ukendt.')).toHaveCount(2);
    await expect(frame.getByRole('listitem')).toHaveCount(0);
  } finally { await app.close(); }
});

test('an app and period must be covered before the filtered count is shown', async ({ page, context }) => {
  const syntheticErrors = syntheticErrorSnapshot();
  syntheticErrors.azure.apps = ['the-room'];
  syntheticErrors.azure.coveredFrom = new Date(Date.now() - 26 * 3_600_000).toISOString();
  syntheticErrors.azure.signals = syntheticErrors.azure.signals.filter(signal => signal.app === 'the-room');
  const app = await startSite({ syntheticErrors });
  try {
    await prepareContext(context, app.base);
    await page.goto(app.base + '?development=errors');
    const frame = page.frameLocator('#development-frame');
    await expect(frame.locator('#azure-count')).toHaveText('Ikke verificeret');
    await frame.getByRole('combobox', { name: 'App', exact: true }).selectOption('the-room');
    await expect(frame.locator('#azure-count')).toHaveText('1');
    await frame.getByRole('combobox', { name: 'Periode' }).selectOption('7');
    await expect(frame.locator('#azure-count')).toHaveText('Ikke verificeret');
    await expect(frame.locator('#azure-coverage')).toContainText('ufuldstændig');
  } finally { await app.close(); }
});

test('a dashboard visitor cannot load the error frame without a sign-in', async ({ page, context }) => {
  const app = await startSite({ syntheticErrors: syntheticErrorSnapshot() });
  try {
    await prepareContext(context, app.base, { signedIn: false });
    await page.goto(app.base + '?development=errors');
    const body = page.frameLocator('#development-frame').locator('body');
    await expect(body).toContainText('Dashboard sign-in required');
    // No error data reaches a signed-out visitor: no counts, issue IDs or pattern lists.
    await expect(page.frameLocator('#development-frame').locator('#linear-count, #azure-count, #linear-issues, #azure-patterns')).toHaveCount(0);
    await expect(body).not.toContainText('SYNTHETIC-');
  } finally { await app.close(); }
});
